import { describe, expect, it } from "vitest";
import type { DataIssue } from "../../src/server/domain/dataIssue";
import {
  validateCourseData,
  validateQuestionRules,
  validateQuestionSources,
  type CourseDataInput,
} from "../../src/server/domain/validation";
import {
  courseMeta,
  judgeQuestion,
  multipleQuestion,
  singleQuestion,
} from "./helpers";

function courseInput(overrides: Partial<CourseDataInput> = {}): CourseDataInput {
  return {
    directoryName: "demo",
    meta: courseMeta("demo"),
    questionSources: [{ file: "questions.json", data: [singleQuestion("q1")] }],
    ...overrides,
  };
}

function invalidIssues(input: CourseDataInput): DataIssue[] {
  const result = validateCourseData(input);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.issues;
}

function issueText(issues: readonly DataIssue[]): string {
  return issues.map((issue) => issue.message).join("\n");
}

describe("validateCourseData — 合法数据", () => {
  it("接受 single / multiple / judge 三种题型的合法题目", () => {
    const result = validateCourseData(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [singleQuestion("q-single"), multipleQuestion("q-multiple"), judgeQuestion("q-judge")],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.course.meta.id).toBe("demo");
    expect(result.course.questions.map((question) => question.id)).toEqual([
      "q-single",
      "q-multiple",
      "q-judge",
    ]);
  });

  it("保留可选字段（tags / description / examDate / order / accentColor）", () => {
    const result = validateCourseData(
      courseInput({
        meta: {
          id: "demo",
          title: "演示课程",
          description: "描述",
          examDate: "2026-01-15",
          order: 2,
          accentColor: "#3f6f5f",
        },
        questionSources: [
          {
            file: "questions.json",
            data: [{ ...singleQuestion("q1"), tags: ["第1章", "基础"] }],
          },
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.course.meta.examDate).toBe("2026-01-15");
    expect(result.course.questions[0]?.tags).toEqual(["第1章", "基础"]);
  });
});

describe("validateCourseData — 三种题型规则", () => {
  it("单选题选项数不是 4 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [singleQuestion("q1", { options: singleQuestion("x").options.slice(0, 3) })],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("单选题必须恰好 4 个选项（期望 key：A、B、C、D；当前 3 个：A、B、C）");
    expect(issues[0]?.file).toBe("questions.json");
    expect(issues[0]?.questionIndex).toBe(1);
    expect(issues[0]?.questionId).toBe("q1");
  });

  it("单选题答案数不是 1 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [{ file: "questions.json", data: [singleQuestion("q1", { answer: ["A", "B"] })] }],
      }),
    );
    expect(issueText(issues)).toContain("单选题必须恰好 1 个答案（当前 2 个）");
  });

  it("多选题答案数少于 2 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [{ file: "questions.json", data: [multipleQuestion("q1", { answer: ["A"] })] }],
      }),
    );
    expect(issueText(issues)).toContain("多选题必须有 2~4 个答案（当前 1 个）");
  });

  it("多选题答案数多于 4 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          { file: "questions.json", data: [multipleQuestion("q1", { answer: ["A", "B", "C", "D", "A"] })] },
        ],
      }),
    );
    const text = issueText(issues);
    expect(text).toContain("多选题必须有 2~4 个答案（当前 5 个）");
    expect(text).toContain("答案 key 重复");
  });

  it("多选题选项数不是 4 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          { file: "questions.json", data: [multipleQuestion("q1", { options: multipleQuestion("x").options.slice(0, 3) })] },
        ],
      }),
    );
    expect(issueText(issues)).toContain("多选题必须恰好 4 个选项（期望 key：A、B、C、D；当前 3 个：A、B、C）");
  });

  it("判断题选项 key 不是 T/F → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              judgeQuestion("q1", {
                options: [
                  { key: "A", text: "正确" },
                  { key: "B", text: "错误" },
                ],
                answer: ["A"],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("判断题选项 key 必须依次为 T、F（当前：A、B）");
  });

  it("判断题答案数不是 1 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [{ file: "questions.json", data: [judgeQuestion("q1", { answer: ["T", "F"] })] }],
      }),
    );
    expect(issueText(issues)).toContain("判断题必须恰好 1 个答案（当前 2 个）");
  });

  it("判断题选项数不是 2 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          { file: "questions.json", data: [judgeQuestion("q1", { options: [{ key: "T", text: "正确" }] })] },
        ],
      }),
    );
    expect(issueText(issues)).toContain("判断题必须恰好 2 个选项（期望 key：T、F；当前 1 个：T）");
  });
});

describe("validateQuestionSources — 结构 + 交叉规则", () => {
  it("选项 key 重复 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              singleQuestion("q1", {
                options: [
                  { key: "A", text: "1" },
                  { key: "B", text: "2" },
                  { key: "C", text: "3" },
                  { key: "C", text: "4" },
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("选项 key 重复：C");
  });

  it("answer 不在选项 key 中 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [{ file: "questions.json", data: [singleQuestion("q1", { answer: ["E"] })] }],
      }),
    );
    expect(issueText(issues)).toContain("答案 key「E」不在选项 key 中（可用：A、B、C、D）");
  });

  it("题干 / 解析为空 → 报错并指出题目 id", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [singleQuestion("q1", { stem: "   " }), singleQuestion("q2", { explanation: "" })],
          },
        ],
      }),
    );
    const text = issueText(issues);
    expect(text).toContain("题干 stem 不能为空");
    expect(text).toContain("解析 explanation 不能为空");
    expect(issues.some((issue) => issue.questionId === "q1" && issue.questionIndex === 1)).toBe(true);
    expect(issues.some((issue) => issue.questionId === "q2" && issue.questionIndex === 2)).toBe(true);
  });

  it("题目结构错误（缺 id / 题型非法 / 多余字段）→ 报错", () => {
    const issues = validateQuestionSources([
      {
        file: "questions.json",
        data: [
          { type: "single", stem: "无 id", options: [], answer: [], explanation: "x" },
          { ...singleQuestion("q2"), type: "essay" },
          { ...singleQuestion("q3"), unexpected: true },
        ],
      },
    ]).issues;
    const text = issueText(issues);
    expect(text).toContain("id");
    expect(text).toContain("题型 type");
    expect(text).toContain("unexpected");
  });

  it("题目文件内容不是数组 → 报错", () => {
    const issues = validateQuestionSources([{ file: "questions.json", data: { questions: [] } }]).issues;
    expect(issueText(issues)).toContain("题目文件内容必须是 JSON 数组");
  });

  it("同一文件内题目 id 重复 → 报错", () => {
    const issues = validateQuestionSources([
      { file: "questions.json", data: [singleQuestion("dup"), singleQuestion("dup")] },
    ]).issues;
    expect(issueText(issues)).toContain("题目 id「dup」重复：已在 questions.json 第 1 题出现");
  });

  it("多文件合并后题目 id 重复 → 报错并给出来源文件", () => {
    const issues = validateQuestionSources([
      { file: "questions/01-a.json", data: [singleQuestion("dup")] },
      { file: "questions/02-b.json", data: [singleQuestion("dup")] },
    ]).issues;
    expect(issueText(issues)).toContain("已在 questions/01-a.json 第 1 题出现");
    expect(issues.at(-1)?.file).toBe("questions/02-b.json");
  });

  it("没有任何题目 → 报错", () => {
    const issues = validateQuestionSources([{ file: "questions.json", data: [] }]).issues;
    expect(issueText(issues)).toContain("没有题目");
  });

  it("validateQuestionRules 对合法题目返回空数组", () => {
    expect(validateQuestionRules(singleQuestion("q1"))).toEqual([]);
    expect(validateQuestionRules(multipleQuestion("q1"))).toEqual([]);
    expect(validateQuestionRules(judgeQuestion("q1"))).toEqual([]);
  });
});

describe("parseCourseMeta — 元数据规则", () => {
  it("id 与目录名不一致 → 报错", () => {
    const issues = invalidIssues(courseInput({ directoryName: "demo", meta: courseMeta("other") }));
    expect(issueText(issues)).toContain("课程 id「other」必须与目录名「demo」一致");
  });

  it("id 不匹配 kebab-case → 报错", () => {
    const issues = invalidIssues(courseInput({ meta: courseMeta("Bad_Course") }));
    expect(issueText(issues)).toContain("课程 id 只能由小写字母、数字和连字符组成");
  });

  it("标题为空 / 缺失 → 报错", () => {
    const issues = invalidIssues(courseInput({ meta: courseMeta("demo", { title: "   " }) }));
    expect(issueText(issues)).toContain("课程标题 title 不能为空");
  });

  it("examDate 格式非法 → 报错", () => {
    const issues = invalidIssues(courseInput({ meta: courseMeta("demo", { examDate: "2026/01/15" }) }));
    expect(issueText(issues)).toContain("考试日期 examDate 必须是 YYYY-MM-DD 格式");
  });
});

describe("选项 key 顺序与判断题文本（docs/question-format.md 硬性约定）", () => {
  it("合法 single/multiple/judge 通过", () => {
    const result = validateCourseData(
      courseInput({
        questionSources: [
          { file: "questions.json", data: [singleQuestion("s1"), multipleQuestion("m1"), judgeQuestion("j1")] },
        ],
      }),
    );
    expect(result.ok).toBe(true);
  });

  it("单选题选项 key 为 W/X/Y/Z → 报错并给出期望与当前值", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              singleQuestion("q1", {
                options: [
                  { key: "W", text: "1" },
                  { key: "X", text: "2" },
                  { key: "Y", text: "3" },
                  { key: "Z", text: "4" },
                ],
                answer: ["W"],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("单选题选项 key 必须依次为 A、B、C、D（当前：W、X、Y、Z）");
  });

  it("单选题选项顺序错乱（B、A、C、D）→ 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              singleQuestion("q1", {
                options: [
                  { key: "B", text: "2" },
                  { key: "A", text: "1" },
                  { key: "C", text: "3" },
                  { key: "D", text: "4" },
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("单选题选项 key 必须依次为 A、B、C、D（当前：B、A、C、D）");
  });

  it("单选题选项 key 小写（a、b、c、d）→ 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              singleQuestion("q1", {
                options: [
                  { key: "a", text: "1" },
                  { key: "b", text: "2" },
                  { key: "c", text: "3" },
                  { key: "d", text: "4" },
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("（当前：a、b、c、d）");
  });

  it("多选题选项顺序错乱 → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              multipleQuestion("q1", {
                options: [
                  { key: "A", text: "1" },
                  { key: "C", text: "3" },
                  { key: "B", text: "2" },
                  { key: "D", text: "4" },
                ],
                answer: ["A", "C"],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("多选题选项 key 必须依次为 A、B、C、D（当前：A、C、B、D）");
  });

  it("判断题选项顺序 F、T → 报错", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              judgeQuestion("q1", {
                options: [
                  { key: "F", text: "错误" },
                  { key: "T", text: "正确" },
                ],
                answer: ["T"],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("判断题选项 key 必须依次为 T、F（当前：F、T）");
  });

  it("判断题 text 写成“对/错” → 报错（必须严格为“正确/错误”）", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              judgeQuestion("q1", {
                options: [
                  { key: "T", text: "对" },
                  { key: "F", text: "错" },
                ],
                answer: ["T"],
              }),
            ],
          },
        ],
      }),
    );
    const text = issueText(issues);
    expect(text).toContain("判断题「T」选项的 text 必须严格为「正确」（当前：「对」）");
    expect(text).toContain("判断题「F」选项的 text 必须严格为「错误」（当前：「错」）");
  });

  it("判断题只有一项 text 不合规 → 精准指出该项", () => {
    const issues = invalidIssues(
      courseInput({
        questionSources: [
          {
            file: "questions.json",
            data: [
              judgeQuestion("q1", {
                options: [
                  { key: "T", text: "正确" },
                  { key: "F", text: "不正确" },
                ],
                answer: ["T"],
              }),
            ],
          },
        ],
      }),
    );
    expect(issueText(issues)).toContain("判断题「F」选项的 text 必须严格为「错误」（当前：「不正确」）");
    expect(issueText(issues)).not.toContain("判断题「T」选项的 text");
  });
});

describe("坏数据中的重复 id 诊断", () => {
  it("第一题 schema 失败但 id 可提取 → 第二题同 id 仍报重复并指出首次位置", () => {
    const issues = validateQuestionSources([
      {
        file: "questions.json",
        data: [{ ...singleQuestion("dup"), stem: "" }, singleQuestion("dup")],
      },
    ]).issues;
    const text = issueText(issues);
    expect(text).toContain("题干 stem 不能为空");
    expect(text).toContain("题目 id「dup」重复：已在 questions.json 第 1 题出现");
    expect(
      issues.some(
        (issue) => issue.questionId === "dup" && issue.questionIndex === 2 && issue.message.includes("重复"),
      ),
    ).toBe(true);
  });

  it("两题都 schema 失败且 id 相同 → 仍报重复", () => {
    const issues = validateQuestionSources([
      {
        file: "questions.json",
        data: [
          { ...singleQuestion("dup"), stem: "" },
          { ...singleQuestion("dup"), explanation: "" },
        ],
      },
    ]).issues;
    expect(issueText(issues)).toContain("题目 id「dup」重复：已在 questions.json 第 1 题出现");
  });

  it("跨文件：第一题 schema 失败也占用 id，后续文件同 id 报重复", () => {
    const issues = validateQuestionSources([
      { file: "questions/01-a.json", data: [{ ...singleQuestion("dup"), stem: "" }] },
      { file: "questions/02-b.json", data: [singleQuestion("dup")] },
    ]).issues;
    expect(issueText(issues)).toContain("已在 questions/01-a.json 第 1 题出现");
    expect(issues.at(-1)?.file).toBe("questions/02-b.json");
  });

  it("不同 id 且都坏 → 不误报重复", () => {
    const issues = validateQuestionSources([
      { file: "questions.json", data: [{ ...singleQuestion("a"), stem: "" }, { ...singleQuestion("b"), stem: "" }] },
    ]).issues;
    expect(issueText(issues)).not.toContain("重复");
  });
});
