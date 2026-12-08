/**
 * Unified review item used by every flashcard view (course all-chapters,
 * single chapter and the mistake notebook).
 */
import type { ChapterQuestion, CourseMeta, Question } from "@shared/contract";
import type { MistakeRef } from "./mistakes";

export interface ReviewItem {
  /** Stable identity: where this question lives in the question bank. */
  ref: MistakeRef;
  question: Question;
  courseTitle: string;
  chapterTitle: string;
}

/** Convert an all-chapters API question into a review item. */
export function chapterQuestionToReviewItem(
  question: ChapterQuestion,
  course: Pick<CourseMeta, "id" | "title">,
): ReviewItem {
  return {
    ref: {
      courseId: course.id,
      chapterId: question.chapterId,
      questionId: question.id,
    },
    question,
    courseTitle: course.title,
    chapterTitle: question.chapterTitle,
  };
}

export function buildBankReviewItems(
  questions: readonly ChapterQuestion[],
  course: Pick<CourseMeta, "id" | "title">,
): ReviewItem[] {
  return questions.map((question) => chapterQuestionToReviewItem(question, course));
}

/** Source label shown above a notebook card, e.g. `免疫学 · 第 3 章 · 抗体`. */
export function reviewItemSourceLabel(item: Pick<ReviewItem, "courseTitle" | "chapterTitle">): string {
  return `${item.courseTitle} · ${item.chapterTitle}`;
}
