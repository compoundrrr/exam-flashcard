import { useCallback, useEffect, useState } from "react";
import type { ChapterQuestion, ChapterSummary, CourseMeta } from "@shared/contract";
import {
  fetchChapterQuestions,
  fetchCourseQuestions,
  getErrorMessage,
  isAbortError,
} from "../api/client";
import { selectionKey, type QuestionSelection } from "../model/selection";
import type { ResourceStatus } from "./useCourses";

/** Normalized payload shared by the all-chapters and single-chapter views. */
export interface QuestionBankData {
  /** Identity of the selection this payload belongs to (stale-render guard). */
  selectionKey: string;
  course: CourseMeta;
  /** `null` for the aggregated all-chapters view. */
  chapter: ChapterSummary | null;
  /** Every question is tagged with the chapter it came from (all views). */
  questions: ChapterQuestion[];
}

export interface QuestionBankResource {
  status: ResourceStatus;
  data: QuestionBankData | null;
  error: string | null;
  retry: () => void;
}

/**
 * Load questions for the current selection.
 *
 * - `chapterId === null` → `GET /api/courses/:courseId/questions` (all chapters)
 * - otherwise → `GET /api/courses/:courseId/chapters/:chapterId/questions`
 *
 * The previous request is aborted whenever the selection changes, and payloads
 * are tagged with the selection they belong to so a stale response can never
 * be rendered for a newer selection.
 */
export function useQuestionBank(selection: QuestionSelection | null): QuestionBankResource {
  const courseId = selection?.courseId ?? null;
  const chapterId = selection?.chapterId ?? null;
  const requestKey = selectionKey(selection);
  const [state, setState] = useState<Omit<QuestionBankResource, "retry">>({
    status: "loading",
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!courseId || !requestKey) {
      setState({ status: "loading", data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setState({ status: "loading", data: null, error: null });

    const request: Promise<QuestionBankData> = chapterId
      ? fetchChapterQuestions(courseId, chapterId, controller.signal).then((payload) => ({
          selectionKey: requestKey,
          course: payload.course,
          chapter: payload.chapter,
          // Normalize the single-chapter payload so every view exposes the
          // same ChapterQuestion shape (needed by the mistake notebook refs).
          questions: payload.questions.map((question) => ({
            ...question,
            chapterId: payload.chapter.id,
            chapterTitle: payload.chapter.title,
          })),
        }))
      : fetchCourseQuestions(courseId, controller.signal).then((payload) => ({
          selectionKey: requestKey,
          course: payload.course,
          chapter: null,
          questions: payload.questions,
        }));

    request
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: "success", data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ status: "error", data: null, error: getErrorMessage(error) });
      });
    return () => controller.abort();
  }, [courseId, chapterId, requestKey, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, retry };
}
