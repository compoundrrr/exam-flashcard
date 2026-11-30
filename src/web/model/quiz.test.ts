import { describe, expect, it } from "vitest";
import type { Question } from "@shared/contract";
import {
  clampIndex,
  formatAnswerKeys,
  formatExamDate,
  formatOptionKey,
  formatQuestionPosition,
  getOptionStatus,
  getVerdict,
  isMultiAnswer,
  isSelectionCorrect,
  progressPercent,
  sortKeysByOptionOrder,
  toggleSelection,
} from "./quiz";

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: "q1",
    type: "single",
    stem: "1 + 1 = ?",
    options: [
      { key: "A", text: "1" },
      { key: "B", text: "2" },
      { key: "C", text: "3" },
      { key: "D", text: "4" },
    ],
    answer: ["B"],
    explanation: "显然。",
    ...overrides,
  };
}

const multipleQuestion = makeQuestion({
  type: "multiple",
  answer: ["A", "C"],
});

const judgeQuestion = makeQuestion({
  type: "judge",
  options: [
    { key: "T", text: "正确" },
    { key: "F", text: "错误" },
  ],
  answer: ["T"],
});

describe("toggleSelection", () => {
  it("replaces the selection for single questions", () => {
    expect(toggleSelection(makeQuestion(), [], "A")).toEqual(["A"]);
    expect(toggleSelection(makeQuestion(), ["A"], "C")).toEqual(["C"]);
    expect(toggleSelection(makeQuestion(), ["C"], "C")).toEqual(["C"]);
  });

  it("replaces the selection for judge questions", () => {
    expect(toggleSelection(judgeQuestion, ["T"], "F")).toEqual(["F"]);
  });

  it("toggles keys for multiple questions, preserving order", () => {
    const first = toggleSelection(multipleQuestion, [], "D");
    expect(first).toEqual(["D"]);
    const second = toggleSelection(multipleQuestion, first, "A");
    expect(second).toEqual(["D", "A"]);
    expect(toggleSelection(multipleQuestion, second, "D")).toEqual(["A"]);
  });

  it("does not mutate the input array", () => {
    const selected = ["A"];
    toggleSelection(multipleQuestion, selected, "B");
    expect(selected).toEqual(["A"]);
  });

  it("recognises multiple-choice questions only", () => {
    expect(isMultiAnswer("multiple")).toBe(true);
    expect(isMultiAnswer("single")).toBe(false);
    expect(isMultiAnswer("judge")).toBe(false);
  });
});

describe("answer checking", () => {
  it("accepts exactly the correct keys", () => {
    expect(isSelectionCorrect(multipleQuestion, ["C", "A"])).toBe(true);
    expect(isSelectionCorrect(makeQuestion(), ["B"])).toBe(true);
  });

  it("rejects missing, extra or duplicated keys", () => {
    expect(isSelectionCorrect(multipleQuestion, ["A"])).toBe(false);
    expect(isSelectionCorrect(multipleQuestion, ["A", "C", "D"])).toBe(false);
    expect(isSelectionCorrect(multipleQuestion, ["A", "A", "C"])).toBe(false);
    expect(isSelectionCorrect(makeQuestion(), [])).toBe(false);
  });

  it("derives the verdict", () => {
    expect(getVerdict(multipleQuestion, [])).toBe("unanswered");
    expect(getVerdict(multipleQuestion, ["A", "C"])).toBe("correct");
    expect(getVerdict(multipleQuestion, ["A", "B"])).toBe("incorrect");
    expect(getVerdict(judgeQuestion, ["F"])).toBe("incorrect");
  });

  it("describes each option after revealing", () => {
    expect(getOptionStatus(multipleQuestion, ["A", "C"], "A")).toBe("correct");
    expect(getOptionStatus(multipleQuestion, ["A"], "C")).toBe("missed");
    expect(getOptionStatus(multipleQuestion, ["A", "B"], "B")).toBe("wrong");
    expect(getOptionStatus(multipleQuestion, ["A", "B"], "D")).toBeNull();
    expect(getOptionStatus(multipleQuestion, [], "A")).toBe("missed");
  });
});

describe("answer formatting", () => {
  it("orders keys like the options and joins with a Chinese comma", () => {
    expect(formatAnswerKeys(multipleQuestion)).toBe("A、C");
    expect(formatAnswerKeys(multipleQuestion, ["C", "A"])).toBe("A、C");
  });

  it("shows the option text for judge questions", () => {
    expect(formatAnswerKeys(judgeQuestion)).toBe("T（正确）");
    expect(formatAnswerKeys(judgeQuestion, ["F"])).toBe("F（错误）");
  });

  it("keeps unknown keys usable as a fallback", () => {
    expect(formatOptionKey(makeQuestion(), "Z")).toBe("Z");
    expect(formatAnswerKeys(makeQuestion(), ["B", "Z"])).toBe("B、Z");
  });

  it("sorts keys by question option order", () => {
    expect(sortKeysByOptionOrder(makeQuestion(), ["D", "B"])).toEqual(["B", "D"]);
  });
});

describe("exam date formatting", () => {
  const thisYear = { getFullYear: () => 2026 };

  it("omits the current year", () => {
    expect(formatExamDate("2026-06-18", thisYear)).toBe("6月18日");
  });

  it("keeps other years explicit", () => {
    expect(formatExamDate("2027-01-05", thisYear)).toBe("2027年1月5日");
    expect(formatExamDate("2025-12-31", thisYear)).toBe("2025年12月31日");
  });

  it("returns null for invalid values", () => {
    expect(formatExamDate("", thisYear)).toBeNull();
    expect(formatExamDate("2026-13-01", thisYear)).toBeNull();
    expect(formatExamDate("2026-02-30", thisYear)).toBeNull();
    expect(formatExamDate("2026-6-18", thisYear)).toBeNull();
    expect(formatExamDate("not-a-date", thisYear)).toBeNull();
  });
});

describe("progress helpers", () => {
  it("clamps indexes", () => {
    expect(clampIndex(-3, 8)).toBe(0);
    expect(clampIndex(3, 8)).toBe(3);
    expect(clampIndex(99, 8)).toBe(7);
    expect(clampIndex(4, 0)).toBe(0);
    expect(clampIndex(Number.NaN, 8)).toBe(0);
  });

  it("computes progress percentages", () => {
    expect(progressPercent(0, 4)).toBe(25);
    expect(progressPercent(3, 4)).toBe(100);
    expect(progressPercent(0, 0)).toBe(0);
    expect(progressPercent(99, 4)).toBe(100);
  });

  it("formats the question counter", () => {
    expect(formatQuestionPosition(2, 8)).toBe("第 3 / 8 题");
    expect(formatQuestionPosition(99, 8)).toBe("第 8 / 8 题");
    expect(formatQuestionPosition(0, 0)).toBe("第 0 / 0 题");
  });
});
