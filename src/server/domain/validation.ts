import { z } from "zod";
import {
  CHOICE_OPTION_KEYS,
  JUDGE_OPTION_KEYS,
  QUESTION_TYPES,
  type CourseMeta,
  type Question,
} from "@shared/contract";
import type { Course } from "./course";
import type { DataIssue } from "./dataIssue";

/**
 * Pure (fs-free) validation of course data.
 *
 * The file repository reads JSON and hands the parsed values to
 * {@link validateCourseData}; problems are returned as {@link DataIssue}s instead
 * of being thrown, so one broken course never takes the whole API down.
 */

export const COURSE_META_FILE = "course.json";

const requiredText = (label: string) =>
  z.string({ message: `${label} 必须是字符串` }).trim().min(1, { message: `${label} 不能为空` });

const optionSchema = z
  .object({
    key: requiredText("选项 key"),
    text: requiredText("选项 text"),
  })
  .strict();

const questionSchema = z
  .object({
    id: requiredText("题目 id"),
    type: z.enum(QUESTION_TYPES, { message: "题型 type 必须是 single / multiple / judge 之一" }),
    stem: requiredText("题干 stem"),
    options: z.array(optionSchema, { message: "选项 options 必须是数组" }),
    answer: z.array(requiredText("答案 key"), { message: "答案 answer 必须是 key 数组" }),
    explanation: requiredText("解析 explanation"),
    tags: z.array(requiredText("标签"), { message: "标签 tags 必须是字符串数组" }).optional(),
  })
  .strict();

const courseMetaSchema = z
  .object({
    id: requiredText("课程 id").regex(
      /^[a-z0-9][a-z0-9-]*$/,
      { message: "课程 id 只能由小写字母、数字和连字符组成（如「clinic-nursing」）" },
    ),
    title: requiredText("课程标题 title"),
    description: z.string().trim().optional(),
    examDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, { message: "考试日期 examDate 必须是 YYYY-MM-DD 格式" })
      .optional(),
    order: z.number().finite().optional(),
    accentColor: z.string().trim().optional(),
  })
  .strict();

/** Parsed contents of one question file (`questions.json` or `questions/<name>.json`). */
export interface QuestionSource {
  /** Path relative to the course directory, e.g. `questions/02-bones.json`. */
  file: string;
  data: unknown;
}

export interface CourseDataInput {
  /** Name of the course directory; the metadata id must match it. */
  directoryName: string;
  /** Parsed JSON of `course.json` (undefined when unreadable). */
  meta: unknown;
  questionSources: readonly QuestionSource[];
}

export type CourseValidationResult =
  | { ok: true; course: Course }
  | { ok: false; issues: DataIssue[] };

/** Validate metadata + questions together, collecting every issue found. */
export function validateCourseData(input: CourseDataInput): CourseValidationResult {
  const metaResult = parseCourseMeta(input.meta, input.directoryName);
  const questionsResult = validateQuestionSources(input.questionSources);
  const issues = [...metaResult.issues, ...questionsResult.issues];
  if (issues.length > 0 || metaResult.meta === undefined) {
    return { ok: false, issues };
  }
  return { ok: true, course: { meta: metaResult.meta, questions: questionsResult.questions } };
}

/** Validate `course.json`; additionally require its id to equal the directory name. */
export function parseCourseMeta(
  raw: unknown,
  directoryName: string,
): { meta?: CourseMeta; issues: DataIssue[] } {
  const parsed = courseMetaSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      issues: parsed.error.issues.map((issue) => ({
        file: COURSE_META_FILE,
        message: `${formatFieldPath(issue.path)}${issue.message}`,
      })),
    };
  }
  const issues: DataIssue[] = [];
  if (parsed.data.id !== directoryName) {
    issues.push({
      file: COURSE_META_FILE,
      message: `课程 id「${parsed.data.id}」必须与目录名「${directoryName}」一致`,
    });
  }
  return { meta: parsed.data, issues };
}

/**
 * Validate and merge question files in the given order.
 * Handles the type-specific rules (counts, option keys, answers) and duplicate ids.
 */
export function validateQuestionSources(sources: readonly QuestionSource[]): {
  questions: Question[];
  issues: DataIssue[];
} {
  const questions: Question[] = [];
  const issues: DataIssue[] = [];
  const firstSeenIds = new Map<string, { file: string; questionIndex: number }>();

  for (const source of sources) {
    if (!Array.isArray(source.data)) {
      issues.push({ file: source.file, message: "题目文件内容必须是 JSON 数组" });
      continue;
    }
    source.data.forEach((rawQuestion: unknown, zeroBasedIndex: number) => {
      const questionIndex = zeroBasedIndex + 1;
      const parsed = questionSchema.safeParse(rawQuestion);
      const extractedId = extractRawQuestionId(rawQuestion);

      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          issues.push({
            file: source.file,
            questionIndex,
            ...(extractedId === undefined ? {} : { questionId: extractedId }),
            message: `${formatFieldPath(issue.path)}${issue.message}`,
          });
        }
        // A structurally broken question still participates in duplicate-id
        // diagnostics when its id is readable, so authors see every repeat at once.
        if (extractedId !== undefined) {
          reportQuestionId(extractedId, source.file, questionIndex, issues, firstSeenIds);
        }
        return;
      }

      const question = parsed.data;
      for (const problem of validateQuestionRules(question)) {
        issues.push({ file: source.file, questionIndex, questionId: question.id, message: problem });
      }
      reportQuestionId(question.id, source.file, questionIndex, issues, firstSeenIds);
      questions.push(question);
    });
  }

  if (questions.length === 0 && issues.length === 0) {
    issues.push({ message: "没有题目：需要提供至少一道题（questions.json 或 questions/*.json）" });
  }
  return { questions, issues };
}

/** Type-specific rules that cannot be expressed with a simple zod schema. */
export function validateQuestionRules(question: Question): string[] {
  const problems: string[] = [];
  const answerCount = question.answer.length;

  const optionKeys = new Set<string>();
  const duplicateOptionKeys = new Set<string>();
  for (const option of question.options) {
    if (optionKeys.has(option.key)) duplicateOptionKeys.add(option.key);
    optionKeys.add(option.key);
  }
  if (duplicateOptionKeys.size > 0) {
    problems.push(`options: 选项 key 重复：${[...duplicateOptionKeys].join("、")}`);
  }

  const seenAnswerKeys = new Set<string>();
  const duplicateAnswerKeys = new Set<string>();
  for (const key of question.answer) {
    if (seenAnswerKeys.has(key)) duplicateAnswerKeys.add(key);
    seenAnswerKeys.add(key);
  }
  if (duplicateAnswerKeys.size > 0) {
    problems.push(`answer: 答案 key 重复：${[...duplicateAnswerKeys].join("、")}`);
  }

  for (const key of seenAnswerKeys) {
    if (!optionKeys.has(key)) {
      const available = [...optionKeys].join("、");
      problems.push(`answer: 答案 key「${key}」不在选项 key 中（可用：${available.length > 0 ? available : "无"}）`);
    }
  }

  switch (question.type) {
    case "single": {
      validateChoiceOptions(question, "单选题", problems);
      if (answerCount !== 1) {
        problems.push(`answer: 单选题必须恰好 1 个答案（当前 ${answerCount} 个）`);
      }
      break;
    }
    case "multiple": {
      validateChoiceOptions(question, "多选题", problems);
      if (answerCount < 2 || answerCount > 4) {
        problems.push(`answer: 多选题必须有 2~4 个答案（当前 ${answerCount} 个）`);
      }
      break;
    }
    case "judge": {
      validateJudgeOptions(question, problems);
      if (answerCount !== 1) {
        problems.push(`answer: 判断题必须恰好 1 个答案（当前 ${answerCount} 个）`);
      }
      break;
    }
  }
  return problems;
}

/** single / multiple: exactly four options whose keys are A, B, C, D in that order. */
function validateChoiceOptions(question: Question, typeLabel: string, problems: string[]): void {
  const actualKeys = question.options.map((option) => option.key);
  const expectedKeys = CHOICE_OPTION_KEYS;
  if (actualKeys.length !== expectedKeys.length) {
    problems.push(
      `options: ${typeLabel}必须恰好 ${expectedKeys.length} 个选项（期望 key：${expectedKeys.join("、")}；当前 ${actualKeys.length} 个：${formatKeys(actualKeys)}）`,
    );
    return;
  }
  if (!hasSameOrder(actualKeys, expectedKeys)) {
    problems.push(
      `options: ${typeLabel}选项 key 必须依次为 ${expectedKeys.join("、")}（当前：${formatKeys(actualKeys)}）`,
    );
  }
}

/** judge: exactly two options T, F in that order; option texts must be 正确 / 错误. */
function validateJudgeOptions(question: Question, problems: string[]): void {
  const actualKeys = question.options.map((option) => option.key);
  const expectedKeys = JUDGE_OPTION_KEYS;
  if (actualKeys.length !== expectedKeys.length) {
    problems.push(
      `options: 判断题必须恰好 ${expectedKeys.length} 个选项（期望 key：${expectedKeys.join("、")}；当前 ${actualKeys.length} 个：${formatKeys(actualKeys)}）`,
    );
    return;
  }
  if (!hasSameOrder(actualKeys, expectedKeys)) {
    problems.push(
      `options: 判断题选项 key 必须依次为 ${expectedKeys.join("、")}（当前：${formatKeys(actualKeys)}）`,
    );
  }
  for (const option of question.options) {
    const expectedText = judgeOptionText(option.key);
    if (expectedText !== undefined && option.text !== expectedText) {
      problems.push(
        `options: 判断题「${option.key}」选项的 text 必须严格为「${expectedText}」（当前：「${option.text}」）`,
      );
    }
  }
}

function judgeOptionText(key: string): string | undefined {
  if (key === "T") return "正确";
  if (key === "F") return "错误";
  return undefined;
}

function hasSameOrder(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && actual.every((key, index) => key === expected[index]);
}

/** Render option keys for error messages, e.g. `A、B、C、D` or `无`. */
function formatKeys(keys: readonly string[]): string {
  return keys.length === 0 ? "无" : keys.join("、");
}

/** Track question ids across files (including schema-invalid questions with a readable id). */
function reportQuestionId(
  id: string,
  file: string,
  questionIndex: number,
  issues: DataIssue[],
  firstSeenIds: Map<string, { file: string; questionIndex: number }>,
): void {
  const previous = firstSeenIds.get(id);
  if (previous === undefined) {
    firstSeenIds.set(id, { file, questionIndex });
    return;
  }
  issues.push({
    file,
    questionIndex,
    questionId: id,
    message: `题目 id「${id}」重复：已在 ${previous.file} 第 ${previous.questionIndex} 题出现`,
  });
}

/** Render a zod issue path such as `options[2].key` for error messages. */
function formatFieldPath(segments: readonly PropertyKey[]): string {
  if (segments.length === 0) return "";
  let result = "";
  for (const segment of segments) {
    if (typeof segment === "number") {
      result += `[${segment}]`;
    } else {
      result += result.length === 0 ? String(segment) : `.${String(segment)}`;
    }
  }
  return `${result}：`;
}

function extractRawQuestionId(rawQuestion: unknown): string | undefined {
  if (typeof rawQuestion !== "object" || rawQuestion === null) return undefined;
  const candidate = (rawQuestion as { id?: unknown }).id;
  if (typeof candidate !== "string") return undefined;
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
