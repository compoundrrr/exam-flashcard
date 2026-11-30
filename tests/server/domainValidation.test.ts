import { describe, expect, it } from "vitest";
import type { DataIssue } from "../../src/server/domain/dataIssue";
import {
  parseCourseMeta,
  validateChapterData,
  validateQuestionRules,
  type ChapterDataInput,
} from "../../src/server/domain/validation";
import {
  chapterFile,
  courseMeta,
  judgeQuestion,
  multipleQuestion,
  singleQuestion,
} from "./helpers";

const FILE_LABEL = "chapters/01-basics.json";
const CHAPTER_ID = "01-basics";

function chapterInput(data: unknown, overrides: Partial<ChapterDataInput> = {}): ChapterDataInput {
  return { chapterId: CHAPTER_ID, fileLabel: FILE_LABEL, data, ...overrides };
}

function invalidChapterIssues(
  data: unknown,
  overrides: Partial<ChapterDataInput> = {},
): DataIssue[] {
  const result = validateChapterData(chapterInput(data, overrides));
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.issues;
}

/** Issues for chapter 01-basics containing the given questions. */
function questionIssues(questions: readonly unknown[]): DataIssue[] {
  return invalidChapterIssues(chapterFile(CHAPTER_ID, questions));
}

function issueText(issues: readonly DataIssue[]): string {
  return issues.map((issue) => issue.message).join("\n");
}

describe("validateChapterData — 合法章节", () => {
  it("接受包含 single / multiple / judge 的合法章节，并保留题目顺序", () => {
    const result = validateChapterData(
      chapterInput(
        chapterFile(CHAPTER_ID, [
          singleQuestion("q-single"),
          multipleQuestion("q-multiple"),
          judgeQuestion("q-judge"),
        ]),
      ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chapter.meta.id).toBe(CHAPTER_ID);
    expect(result.chapter.meta.title).toBe(`章节 ${CHAPTER_ID}`);
    expect(result.chapter.questions.map((question) => question.id)).toEqual([
      "q-single",
      "q-multiple",
      "q-judge",
    ]);
  });

  it("保留章节可选字段（description / order）", () => {
    const result = validateChapterData(
      chapterInput(
        chapterFile(CHAPTER_ID, [singleQuestion("q1")], {
          title: "第 1 章 基础",
          description: "章节说明",
          order: 3,
        }),
      ),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.chapter.meta).toEqual({
      id: CHAPTER_ID,
      title: "第 1 章 基础",
      description: "章节说明",
      order: 3,
    });
  });

  it("题目 id 只需在所属章节内唯一（不同章节可复用 id）", () => {
    const first = validateChapterData(
      chapterInput(chapterFile(CHAPTER_ID, [singleQuestion("q1")])),
    );
    const second = validateChapterData(
      chapterInput(chapterFile("02-advanced", [singleQuestion("q1")]), {
        chapterId: "02-advanced",
        fileLabel: "chapters/02-advanced.json",
      }),
    );

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
  });
});

describe("validateChapterData — 章节结构规则", () => {
  it("章节 id 与文件名不一致 → 报错", () => {
    const issues = invalidChapterIssues(
      chapterFile(CHAPTER_ID, [singleQuestion("q1")], { id: "other-chapter" }),
    );
    expect(issueText(issues)).toContain("章节 id「other-chapter」必须与文件名「01-basics.json」一致");
    expect(issues[0]?.file).toBe(FILE_LABEL);
  });

  it("章节 id 不符合 kebab-case → 报错", () => {
    const issues = invalidChapterIssues(
      chapterFile(CHAPTER_ID, [singleQuestion("q1")], { id: "Bad_Chapter" }),
    );
    expect(issueText(issues)).toContain("章节 id 只能由小写字母、数字和连字符组成");
  });

  it("章节文件名不合法 → 报错（无需解析内容）", () => {
    const issues = validateChapterData(
      chapterInput(chapterFile("Bad_Chapter", [singleQuestion("q1")]), {
        chapterId: "Bad_Chapter",
        fileLabel: "chapters/Bad_Chapter.json",
      }),
    );
    expect(issues.ok).toBe(false);
    if (issues.ok) return;
    expect(issueText(issues.issues)).toContain("章节文件名不合法");
  });

  it("章节标题为空 → 报错", () => {
    const issues = invalidChapterIssues(
      chapterFile(CHAPTER_ID, [singleQuestion("q1")], { title: "   " }),
    );
    expect(issueText(issues)).toContain("章节标题 title 不能为空");
  });

  it("章节 order 不是数字 → 报错", () => {
    const issues = invalidChapterIssues({
      ...chapterFile(CHAPTER_ID, [singleQuestion("q1")]),
      order: "first",
    });
    expect(issues.length).toBeGreaterThan(0);
    expect(issueText(issues)).toContain("order");
  });

  it("章节 questions 为空数组 → 报错（每章至少 1 题）", () => {
    const issues = invalidChapterIssues(chapterFile(CHAPTER_ID, []));
    expect(issueText(issues)).toContain("章节至少需要 1 道题目");
  });

  it("章节 questions 不是数组 → 报错", () => {
    const issues = invalidChapterIssues({
      ...chapterFile(CHAPTER_ID, []),
      questions: { 0: singleQuestion("q1") },
    });
    expect(issueText(issues)).toContain("题目数组 questions 必须是数组");
  });

  it("章节对象出现多余字段 → 严格模式报错", () => {
    const issues = invalidChapterIssues({
      ...chapterFile(CHAPTER_ID, [singleQuestion("q1")]),
      unknownField: true,
    });
    expect(issueText(issues)).toContain("unknownField");
  });

  it("章节文件顶层不是对象 → 报错", () => {
    const issues = invalidChapterIssues([singleQuestion("q1")]);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]?.file).toBe(FILE_LABEL);
  });
});

describe("题目规则 — 三种题型", () => {
  it("单选题选项数不是 4 → 报错并给期望/当前值", () => {
    const issues = questionIssues([
      singleQuestion("q1", { options: singleQuestion("x").options.slice(0, 3) }),
    ]);
    expect(issueText(issues)).toContain(
      "单选题必须恰好 4 个选项（期望 key：A、B、C、D；当前 3 个：A、B、C）",
    );
    expect(issues[0]?.file).toBe(FILE_LABEL);
    expect(issues[0]?.questionIndex).toBe(1);
    expect(issues[0]?.questionId).toBe("q1");
  });

  it("单选题答案数不是 1 → 报错", () => {
    const issues = questionIssues([singleQuestion("q1", { answer: ["A", "B"] })]);
    expect(issueText(issues)).toContain("单选题必须恰好 1 个答案（当前 2 个）");
  });

  it("多选题答案数少于 2 / 多于 4 / 选项数不是 4 → 报错", () => {
    expect(
      issueText(questionIssues([multipleQuestion("q1", { answer: ["A"] })])),
    ).toContain("多选题必须有 2~4 个答案（当前 1 个）");
    expect(
      issueText(questionIssues([multipleQuestion("q1", { answer: ["A", "B", "C", "D", "A"] })])),
    ).toContain("多选题必须有 2~4 个答案（当前 5 个）");
    expect(
      issueText(
        questionIssues([multipleQuestion("q1", { options: multipleQuestion("x").options.slice(0, 3) })]),
      ),
    ).toContain("多选题必须恰好 4 个选项");
  });

  it("判断题选项数/选项 key 不是 T,F → 报错", () => {
    expect(
      issueText(questionIssues([judgeQuestion("q1", { options: [{ key: "T", text: "正确" }] })])),
    ).toContain("判断题必须恰好 2 个选项（期望 key：T、F；当前 1 个：T）");
    expect(
      issueText(
        questionIssues([
          judgeQuestion("q1", {
            options: [
              { key: "A", text: "正确" },
              { key: "B", text: "错误" },
            ],
            answer: ["A"],
          }),
        ]),
      ),
    ).toContain("判断题选项 key 必须依次为 T、F（当前：A、B）");
  });

  it("判断题答案数不是 1 → 报错", () => {
    const issues = questionIssues([judgeQuestion("q1", { answer: ["T", "F"] })]);
    expect(issueText(issues)).toContain("判断题必须恰好 1 个答案（当前 2 个）");
  });
});

describe("题目规则 — 选项 key 顺序与判断题文本（文档硬性约定）", () => {
  it("合法 single/multiple/judge 通过", () => {
    const result = validateChapterData(
      chapterInput(chapterFile(CHAPTER_ID, [singleQuestion("s"), multipleQuestion("m"), judgeQuestion("j")])),
    );
    expect(result.ok).toBe(true);
    expect(validateQuestionRules(singleQuestion("q1"))).toEqual([]);
    expect(validateQuestionRules(multipleQuestion("q1"))).toEqual([]);
    expect(validateQuestionRules(judgeQuestion("q1"))).toEqual([]);
  });

  it("单选题选项 key 为 W/X/Y/Z → 报错并给出期望与当前值", () => {
    const issues = questionIssues([
      singleQuestion("q1", {
        options: [
          { key: "W", text: "1" },
          { key: "X", text: "2" },
          { key: "Y", text: "3" },
          { key: "Z", text: "4" },
        ],
        answer: ["W"],
      }),
    ]);
    expect(issueText(issues)).toContain("单选题选项 key 必须依次为 A、B、C、D（当前：W、X、Y、Z）");
  });

  it("单选题选项顺序错乱 / 小写 → 报错", () => {
    const reordered = questionIssues([
      singleQuestion("q1", {
        options: [
          { key: "B", text: "2" },
          { key: "A", text: "1" },
          { key: "C", text: "3" },
          { key: "D", text: "4" },
        ],
      }),
    ]);
    expect(issueText(reordered)).toContain("（当前：B、A、C、D）");

    const lowercase = questionIssues([
      singleQuestion("q1", {
        options: [
          { key: "a", text: "1" },
          { key: "b", text: "2" },
          { key: "c", text: "3" },
          { key: "d", text: "4" },
        ],
      }),
    ]);
    expect(issueText(lowercase)).toContain("（当前：a、b、c、d）");
  });

  it("多选题选项顺序错乱 → 报错", () => {
    const issues = questionIssues([
      multipleQuestion("q1", {
        options: [
          { key: "A", text: "1" },
          { key: "C", text: "3" },
          { key: "B", text: "2" },
          { key: "D", text: "4" },
        ],
        answer: ["A", "C"],
      }),
    ]);
    expect(issueText(issues)).toContain("多选题选项 key 必须依次为 A、B、C、D（当前：A、C、B、D）");
  });

  it("判断题选项顺序 F、T → 报错", () => {
    const issues = questionIssues([
      judgeQuestion("q1", {
        options: [
          { key: "F", text: "错误" },
          { key: "T", text: "正确" },
        ],
      }),
    ]);
    expect(issueText(issues)).toContain("判断题选项 key 必须依次为 T、F（当前：F、T）");
  });

  it("判断题 text 写成“对/错” → 报错（必须严格为正确/错误）", () => {
    const issues = questionIssues([
      judgeQuestion("q1", {
        options: [
          { key: "T", text: "对" },
          { key: "F", text: "错" },
        ],
      }),
    ]);
    const text = issueText(issues);
    expect(text).toContain("判断题「T」选项的 text 必须严格为「正确」（当前：「对」）");
    expect(text).toContain("判断题「F」选项的 text 必须严格为「错误」（当前：「错」）");
  });
});

describe("题目规则 — 通用校验与坏数据重复 id 诊断", () => {
  it("选项 key 重复 / 答案 key 重复 / answer 越界 → 报错", () => {
    const duplicateOptions = issueText(
      questionIssues([
        singleQuestion("q1", {
          options: [
            { key: "A", text: "1" },
            { key: "B", text: "2" },
            { key: "C", text: "3" },
            { key: "C", text: "4" },
          ],
        }),
      ]),
    );
    expect(duplicateOptions).toContain("选项 key 重复：C");
    expect(
      issueText(questionIssues([multipleQuestion("q1", { answer: ["A", "A"] })])),
    ).toContain("答案 key 重复");
    expect(issueText(questionIssues([singleQuestion("q1", { answer: ["E"] })]))).toContain(
      "答案 key「E」不在选项 key 中（可用：A、B、C、D）",
    );
  });

  it("题干 / 解析为空 → 报错并指出题号与题目 id", () => {
    const issues = questionIssues([
      singleQuestion("q1", { stem: "   " }),
      singleQuestion("q2", { explanation: "" }),
    ]);
    const text = issueText(issues);
    expect(text).toContain("题干 stem 不能为空");
    expect(text).toContain("解析 explanation 不能为空");
    expect(issues.some((issue) => issue.questionId === "q1" && issue.questionIndex === 1)).toBe(true);
    expect(issues.some((issue) => issue.questionId === "q2" && issue.questionIndex === 2)).toBe(true);
  });

  it("题目结构错误（缺 id / 题型非法 / 多余字段）→ 报错", () => {
    const issues = questionIssues([
      { type: "single", stem: "无 id", options: [], answer: [], explanation: "x" },
      { ...singleQuestion("q2"), type: "essay" },
      { ...singleQuestion("q3"), unexpected: true },
    ]);
    const text = issueText(issues);
    expect(text).toContain("id");
    expect(text).toContain("题型 type");
    expect(text).toContain("unexpected");
  });

  it("章节内题目 id 重复 → 报错并指出首次出现位置", () => {
    const issues = questionIssues([singleQuestion("dup"), singleQuestion("dup")]);
    expect(issueText(issues)).toContain("题目 id「dup」重复：已在 chapters/01-basics.json 第 1 题出现");
  });

  it("schema 失败但 id 可提取的题也参与重复 id 诊断", () => {
    const issues = questionIssues([
      { ...singleQuestion("dup"), stem: "" },
      singleQuestion("dup"),
    ]);
    expect(issueText(issues)).toContain("题干 stem 不能为空");
    expect(issueText(issues)).toContain("题目 id「dup」重复：已在 chapters/01-basics.json 第 1 题出现");
  });

  it("两题都 schema 失败且 id 相同 → 仍报重复", () => {
    const issues = questionIssues([
      { ...singleQuestion("dup"), stem: "" },
      { ...singleQuestion("dup"), explanation: "" },
    ]);
    expect(issueText(issues)).toContain("题目 id「dup」重复");
  });

  it("不同 id 且都坏 → 不误报重复", () => {
    const issues = questionIssues([
      { ...singleQuestion("a"), stem: "" },
      { ...singleQuestion("b"), stem: "" },
    ]);
    expect(issueText(issues)).not.toContain("重复");
  });
});

describe("parseCourseMeta — 课程元数据规则", () => {
  function metaIssues(raw: unknown, directoryName = "demo"): DataIssue[] {
    return parseCourseMeta(raw, directoryName).issues;
  }

  it("合法元数据通过", () => {
    const result = parseCourseMeta(
      { id: "demo", title: "演示课程", examDate: "2026-01-15", order: 2 },
      "demo",
    );
    expect(result.issues).toEqual([]);
    expect(result.meta?.examDate).toBe("2026-01-15");
  });

  it("id 与目录名不一致 / id 不是 kebab-case / 标题为空 → 报错", () => {
    expect(issueText(metaIssues(courseMeta("other")))).toContain(
      "课程 id「other」必须与目录名「demo」一致",
    );
    expect(issueText(metaIssues(courseMeta("Bad_Course")))).toContain(
      "课程 id 只能由小写字母、数字和连字符组成",
    );
    expect(issueText(metaIssues(courseMeta("demo", { title: "   " })))).toContain(
      "课程标题 title 不能为空",
    );
  });

  it("examDate 格式非法 / 多余字段 → 报错", () => {
    expect(
      issueText(metaIssues(courseMeta("demo", { examDate: "2026/01/15" }))),
    ).toContain("考试日期 examDate 必须是 YYYY-MM-DD 格式");
    expect(issueText(metaIssues({ ...courseMeta("demo"), unknown: 1 }))).toContain("unknown");
  });
});
