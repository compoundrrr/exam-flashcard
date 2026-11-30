import { describe, expect, it } from "vitest";
import type { ChapterSummary, CourseSummary } from "@shared/contract";
import {
  ALL_CHAPTERS_LABEL,
  defaultSelection,
  findChapter,
  findCourse,
  firstSelectionOfCourse,
  formatScopeLabel,
  isSelectionValid,
  resolveSelection,
  sameSelection,
  selectedChapter,
  selectionKey,
} from "./selection";

function chapter(id: string, title = id, questionCount = 2): ChapterSummary {
  return { id, title, questionCount };
}

function course(
  id: string,
  title = id,
  chapters: ChapterSummary[] = [],
): CourseSummary {
  return {
    id,
    title,
    questionCount: chapters.reduce((sum, item) => sum + item.questionCount, 0),
    chapterCount: chapters.length,
    chapters,
  };
}

const chapterOne = chapter("ch-1", "第 1 章 · 基础", 3);
const chapterTwo = chapter("ch-2", "第 2 章 · 进阶", 5);
const courseA = course("course-a", "课程 A", [chapterOne, chapterTwo]);
const courseB = course("course-b", "课程 B", [chapter("ch-b1", "唯一章节", 2)]);
const courseNoChapters = course("course-empty", "无章节课程");
const courses = [courseA, courseB, courseNoChapters];

describe("selection identity", () => {
  it("builds stable keys", () => {
    expect(selectionKey(null)).toBeNull();
    expect(selectionKey({ courseId: "a", chapterId: null })).toBe("a::*");
    expect(selectionKey({ courseId: "a", chapterId: "ch-1" })).toBe("a::ch-1");
  });

  it("compares selections by value", () => {
    expect(sameSelection(null, null)).toBe(true);
    expect(
      sameSelection(
        { courseId: "a", chapterId: null },
        { courseId: "a", chapterId: null },
      ),
    ).toBe(true);
    expect(
      sameSelection(
        { courseId: "a", chapterId: null },
        { courseId: "a", chapterId: "ch-1" },
      ),
    ).toBe(false);
    expect(sameSelection({ courseId: "a", chapterId: null }, null)).toBe(false);
  });
});

describe("lookup helpers", () => {
  it("finds courses and chapters", () => {
    expect(findCourse(courses, "course-a")?.title).toBe("课程 A");
    expect(findCourse(courses, "missing")).toBeNull();
    expect(findCourse(courses, null)).toBeNull();
    expect(findChapter(courseA, "ch-2")?.title).toBe("第 2 章 · 进阶");
    expect(findChapter(courseA, null)).toBeNull();
    expect(findChapter(null, "ch-2")).toBeNull();
    expect(findChapter(courseA, "missing")).toBeNull();
  });

  it("resolves the selected chapter object (null for all chapters)", () => {
    expect(selectedChapter(courses, { courseId: "course-a", chapterId: "ch-1" })).toEqual(chapterOne);
    expect(selectedChapter(courses, { courseId: "course-a", chapterId: null })).toBeNull();
    expect(selectedChapter(courses, { courseId: "missing", chapterId: "ch-1" })).toBeNull();
    expect(selectedChapter(courses, null)).toBeNull();
  });

  it("formats the scope label", () => {
    expect(formatScopeLabel(null)).toBe(ALL_CHAPTERS_LABEL);
    expect(formatScopeLabel(chapterOne)).toBe("第 1 章 · 基础");
  });
});

describe("selection validity", () => {
  it("rejects missing/unknown selections", () => {
    expect(isSelectionValid(null, courses)).toBe(false);
    expect(isSelectionValid({ courseId: "missing", chapterId: null }, courses)).toBe(false);
    expect(isSelectionValid({ courseId: "missing", chapterId: "ch-1" }, courses)).toBe(false);
  });

  it("accepts the all-chapters view of an existing course", () => {
    expect(isSelectionValid({ courseId: "course-a", chapterId: null }, courses)).toBe(true);
    expect(isSelectionValid({ courseId: "course-empty", chapterId: null }, courses)).toBe(true);
  });

  it("accepts existing chapters and rejects removed ones", () => {
    expect(isSelectionValid({ courseId: "course-a", chapterId: "ch-1" }, courses)).toBe(true);
    expect(isSelectionValid({ courseId: "course-a", chapterId: "removed" }, courses)).toBe(false);
  });
});

describe("fallback selection", () => {
  it("starts a course at its first chapter", () => {
    expect(firstSelectionOfCourse(courseA)).toEqual({ courseId: "course-a", chapterId: "ch-1" });
    expect(firstSelectionOfCourse(courseNoChapters)).toEqual({
      courseId: "course-empty",
      chapterId: null,
    });
  });

  it("defaults to the first course's first chapter", () => {
    expect(defaultSelection(courses)).toEqual({ courseId: "course-a", chapterId: "ch-1" });
    expect(defaultSelection([])).toBeNull();
  });

  it("keeps a valid selection without creating a new object", () => {
    const valid = { courseId: "course-b", chapterId: "ch-b1" };
    expect(resolveSelection(valid, courses)).toBe(valid);
    const all = { courseId: "course-a", chapterId: null };
    expect(resolveSelection(all, courses)).toBe(all);
  });

  it("falls back to the first course's first chapter when the selection is stale", () => {
    const fallback = { courseId: "course-a", chapterId: "ch-1" };
    expect(resolveSelection(null, courses)).toEqual(fallback);
    expect(resolveSelection({ courseId: "removed", chapterId: null }, courses)).toEqual(fallback);
    // A removed chapter invalidates the selection, so it falls back to the
    // first course's first chapter (task requirement).
    expect(resolveSelection({ courseId: "course-a", chapterId: "removed" }, courses)).toEqual(
      fallback,
    );
    expect(resolveSelection({ courseId: "course-a", chapterId: "ch-2" }, [])).toBeNull();
  });
});
