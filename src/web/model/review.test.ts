import { describe, expect, it } from "vitest";
import type { ChapterQuestion } from "@shared/contract";
import {
  buildBankReviewItems,
  chapterQuestionToReviewItem,
  reviewItemSourceLabel,
} from "./review";

function makeChapterQuestion(overrides: Partial<ChapterQuestion> = {}): ChapterQuestion {
  return {
    id: "q-1",
    type: "single",
    stem: "题干",
    options: [
      { key: "A", text: "甲" },
      { key: "B", text: "乙" },
      { key: "C", text: "丙" },
      { key: "D", text: "丁" },
    ],
    answer: ["A"],
    explanation: "解析",
    chapterId: "03-antibody",
    chapterTitle: "第 3 章 · 抗体",
    ...overrides,
  };
}

describe("review items", () => {
  it("turns a tagged all-chapters question into a review item", () => {
    const item = chapterQuestionToReviewItem(makeChapterQuestion(), {
      id: "immunology",
      title: "免疫学",
    });
    expect(item.ref).toEqual({
      courseId: "immunology",
      chapterId: "03-antibody",
      questionId: "q-1",
    });
    expect(item.question.id).toBe("q-1");
    expect(reviewItemSourceLabel(item)).toBe("免疫学 · 第 3 章 · 抗体");
  });

  it("builds bank items in API order", () => {
    const items = buildBankReviewItems(
      [makeChapterQuestion({ id: "a" }), makeChapterQuestion({ id: "b", chapterTitle: "第 5 章" })],
      { id: "immunology", title: "免疫学" },
    );
    expect(items.map((item) => item.question.id)).toEqual(["a", "b"]);
    expect(items[1]?.chapterTitle).toBe("第 5 章");
  });
});
