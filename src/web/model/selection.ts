/**
 * Pure helpers for the course/chapter selection model.
 *
 * A selection is `{ courseId, chapterId }` where `chapterId === null` means
 * "all chapters of the course". Nothing here touches React, the DOM or fetch.
 */
import type { ChapterSummary, CourseSummary } from "@shared/contract";

/** Label used for the aggregated "all chapters" view. */
export const ALL_CHAPTERS_LABEL = "全部章节";

export interface QuestionSelection {
  courseId: string;
  /** `null` = the aggregated view of every chapter in the course. */
  chapterId: string | null;
}

/** Stable string identity, handy for guards, effects and stale-data checks. */
export function selectionKey(selection: QuestionSelection | null): string | null {
  if (!selection) return null;
  return `${selection.courseId}::${selection.chapterId ?? "*"}`;
}

export function sameSelection(
  left: QuestionSelection | null,
  right: QuestionSelection | null,
): boolean {
  return selectionKey(left) === selectionKey(right);
}

export function findCourse(
  courses: readonly CourseSummary[],
  courseId: string | null,
): CourseSummary | null {
  if (!courseId) return null;
  return courses.find((course) => course.id === courseId) ?? null;
}

export function findChapter(
  course: Pick<CourseSummary, "chapters"> | null | undefined,
  chapterId: string | null,
): ChapterSummary | null {
  if (!course || !chapterId) return null;
  return course.chapters.find((chapter) => chapter.id === chapterId) ?? null;
}

/** True when the selection still points at an existing course/chapter. */
export function isSelectionValid(
  selection: QuestionSelection | null,
  courses: readonly CourseSummary[],
): boolean {
  if (!selection) return false;
  const course = findCourse(courses, selection.courseId);
  if (!course) return false;
  if (selection.chapterId === null) return true;
  return course.chapters.some((chapter) => chapter.id === selection.chapterId);
}

/** Preferred starting point inside a course: its first chapter, else all. */
export function firstSelectionOfCourse(course: CourseSummary): QuestionSelection {
  return { courseId: course.id, chapterId: course.chapters[0]?.id ?? null };
}

/** Fallback when there is nothing remembered/valid: first course, first chapter. */
export function defaultSelection(courses: readonly CourseSummary[]): QuestionSelection | null {
  const first = courses[0];
  return first ? firstSelectionOfCourse(first) : null;
}

/**
 * Keep the remembered selection when it is still valid, otherwise fall back to
 * the first course's first chapter (or all chapters when it has none).
 *
 * Returns the same object reference when the selection is valid, so it can be
 * used directly inside a `setState` updater without causing render loops.
 */
export function resolveSelection(
  current: QuestionSelection | null,
  courses: readonly CourseSummary[],
): QuestionSelection | null {
  if (current && isSelectionValid(current, courses)) return current;
  return defaultSelection(courses);
}

/** Human label for the current scope: chapter title or 「全部章节」. */
export function formatScopeLabel(chapter: Pick<ChapterSummary, "title"> | null): string {
  return chapter?.title ?? ALL_CHAPTERS_LABEL;
}

/** The chapter object the selection refers to (null for the all-chapters view). */
export function selectedChapter(
  courses: readonly CourseSummary[],
  selection: QuestionSelection | null,
): ChapterSummary | null {
  const course = findCourse(courses, selection?.courseId ?? null);
  return findChapter(course, selection?.chapterId ?? null);
}
