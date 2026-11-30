import { z } from "zod";
import {
  CHOICE_OPTION_KEYS,
  JUDGE_OPTION_KEYS,
  QUESTION_TYPES,
  type ChapterMeta,
  type CourseMeta,
  type Question,
} from "@shared/contract";
import type { Chapter } from "./chapter";
import { CHAPTER_ID_PATTERN, isValidChapterId } from "./chapter";
import type { DataIssue } from "./dataIssue";

/**
 * Pure (fs-free) validation of course metadata, chapters and questions.
 *
 * The file repository reads JSON and hands the parsed values to
 * {@link parseCourseMeta} / {@link validateChapterData}; problems are returned as
 * {@link DataIssue}s instead of being thrown, so a broken chapter never takes
 * the whole course or API down.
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

/** Contents of `data/courses/<course-id>/chapters/<chapter-id>.json`. */
const chapterSchema = z
  .object({
    id: requiredText("章节 id").regex(CHAPTER_ID_PATTERN, {
      message: "章节 id 只能由小写字母、数字和连字符组成（如「01-basics」）",
    }),
    title: requiredText("章节标题 title"),
    description: z.string().trim().optional(),
    order: z.number().finite().optional(),
    questions: z
      .array(z.unknown(), { message: "题目数组 questions 必须是数组" })
      .min(1, { message: "章节至少需要 1 道题目（questions 不能为空数组）" }),
  })
  .strict();

/** Parsed contents of one chapter file, plus the context needed for diagnostics. */
export interface ChapterDataInput {
  /** Chapter id derived from the file name (without `.json`). */
  chapterId: string;
  /** Path of the chapter file relative to the course directory, e.g. `chapters/01-basics.json`. */
  fileLabel: string;
  /** Parsed JSON of the chapter file (undefined when unreadable). */
  data: unknown;
}

export type ChapterValidationResult =
  | { ok: true; chapter: Chapter }
  | { ok: false; issues: DataIssue[] };

/**
 * Validate `course.json`; additionally require its id to equal the directory name.
 * Problems are returned, never thrown.
 */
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
 * Validate one chapter file: metadata (id must equal the file name), at least
 * one question and the question rules. Returns every issue found instead of
 * throwing so the caller can keep the other chapters of the course.
 */
export function validateChapterData(input: ChapterDataInput): ChapterValidationResult {
  if (!isValidChapterId(input.chapterId)) {
    return {
      ok: false,
      issues: [
        {
          file: input.fileLabel,
          message: `章节文件名不合法：文件名（不含 .json）必须匹配 ${CHAPTER_ID_PATTERN.source}（小写字母、数字、连字符，且不以连字符开头）`,
        },
      ],
    };
  }

  const parsed = chapterSchema.safeParse(input.data);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        file: input.fileLabel,
        message: `${formatFieldPath(issue.path)}${issue.message}`,
      })),
    };
  }

  const issues: DataIssue[] = [];
  if (parsed.data.id !== input.chapterId) {
    issues.push({
      file: input.fileLabel,
      message: `章节 id「${parsed.data.id}」必须与文件名「${input.chapterId}.json」一致`,
    });
  }
  const questionsResult = validateQuestionList(parsed.data.questions, input.fileLabel);
  issues.push(...questionsResult.issues);
  if (issues.length > 0) {
    return { ok: false, issues };
  }

  const meta: ChapterMeta = {
    id: parsed.data.id,
    title: parsed.data.title,
    ...(parsed.data.description === undefined ? {} : { description: parsed.data.description }),
    ...(parsed.data.order === undefined ? {} : { order: parsed.data.order }),
  };
  return { ok: true, chapter: { meta, questions: questionsResult.questions } };
}

/**
 * Validate a chapter's question array. Question ids must be unique within the
 * chapter; a question whose id is readable still participates in duplicate-id
 * diagnostics even when its own schema validation fails.
 */
export function validateQuestionList(
  rawQuestions: readonly unknown[],
  fileLabel: string,
): { questions: Question[]; issues: DataIssue[] } {
  const questions: Question[] = [];
  const issues: DataIssue[] = [];
  const firstSeenIds = new Map<string, { file: string; questionIndex: number }>();

  rawQuestions.forEach((rawQuestion, zeroBasedIndex) => {
    const questionIndex = zeroBasedIndex + 1;
    const parsed = questionSchema.safeParse(rawQuestion);
    const extractedId = extractRawQuestionId(rawQuestion);

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        issues.push({
          file: fileLabel,
          questionIndex,
          ...(extractedId === undefined ? {} : { questionId: extractedId }),
          message: `${formatFieldPath(issue.path)}${issue.message}`,
        });
      }
      if (extractedId !== undefined) {
        reportQuestionId(extractedId, fileLabel, questionIndex, issues, firstSeenIds);
      }
      return;
    }

    const question = parsed.data;
    for (const problem of validateQuestionRules(question)) {
      issues.push({ file: fileLabel, questionIndex, questionId: question.id, message: problem });
    }
    reportQuestionId(question.id, fileLabel, questionIndex, issues, firstSeenIds);
    questions.push(question);
  });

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

/** Track question ids inside one chapter (including schema-invalid questions with a readable id). */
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
