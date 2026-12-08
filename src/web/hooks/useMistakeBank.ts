import { useCallback, useEffect, useRef, useState } from "react";
import type { CourseSummary, Question } from "@shared/contract";
import { fetchChapterQuestions, getErrorMessage, isAbortError } from "../api/client";
import { findStaleMistakes, type MistakeEntry } from "../model/mistakes";
import type { ReviewItem } from "../model/review";
import type { ResourceStatus } from "./useCourses";

export interface MistakeBankResource {
  status: ResourceStatus;
  items: ReviewItem[];
  error: string | null;
  /** Entries that no longer exist in the question bank (deleted course/chapter/question). */
  skippedCount: number;
  /**
   * The exact stale entries (only filled after a successful chapter load, so a
   * network failure can never trigger a prune of perfectly valid entries).
   */
  staleEntries: MistakeEntry[];
  retry: () => void;
}

interface MistakeBankState {
  status: ResourceStatus;
  items: ReviewItem[];
  error: string | null;
  skippedCount: number;
  staleEntries: MistakeEntry[];
}

interface ChapterTarget {
  key: string;
  courseId: string;
  courseTitle: string;
  chapterId: string;
  chapterTitle: string;
}

/**
 * Resolve notebook entries into reviewable questions.
 *
 * Entries are grouped per course+chapter and fetched through the existing
 * chapter endpoint; loaded chapters are cached for the lifetime of the hook.
 * Entries whose course/chapter/question has been deleted are skipped safely,
 * and network failures surface as a retryable error state.
 */
export function useMistakeBank(
  entries: readonly MistakeEntry[],
  courses: readonly CourseSummary[] | null,
): MistakeBankResource {
  const [state, setState] = useState<MistakeBankState>({
    status: "loading",
    items: [],
    error: null,
    skippedCount: 0,
    staleEntries: [],
  });
  const [attempt, setAttempt] = useState(0);
  const cacheRef = useRef<Map<string, Question[]>>(new Map());

  useEffect(() => {
    if (!courses) {
      setState({ status: "loading", items: [], error: null, skippedCount: 0, staleEntries: [] });
      return;
    }

    const courseById = new Map(courses.map((course) => [course.id, course]));
    const targets = new Map<string, ChapterTarget>();
    for (const entry of entries) {
      const course = courseById.get(entry.courseId);
      const chapter = course?.chapters.find((item) => item.id === entry.chapterId);
      if (!course || !chapter) continue;
      const key = `${course.id}::${chapter.id}`;
      if (!targets.has(key)) {
        targets.set(key, {
          key,
          courseId: course.id,
          courseTitle: course.title,
          chapterId: chapter.id,
          chapterTitle: chapter.title,
        });
      }
    }

    const assemble = (): {
      items: ReviewItem[];
      skippedCount: number;
      staleEntries: MistakeEntry[];
    } => {
      const items: ReviewItem[] = [];
      for (const entry of entries) {
        const course = courseById.get(entry.courseId);
        const chapter = course?.chapters.find((item) => item.id === entry.chapterId);
        if (!course || !chapter) continue;
        const questions = cacheRef.current.get(`${course.id}::${chapter.id}`);
        const question = questions?.find((item) => item.id === entry.questionId);
        if (!question) continue;
        items.push({
          ref: {
            courseId: entry.courseId,
            chapterId: entry.chapterId,
            questionId: entry.questionId,
          },
          question,
          courseTitle: course.title,
          chapterTitle: chapter.title,
        });
      }
      const staleEntries = findStaleMistakes(
        entries,
        items.map((item) => item.ref),
      );
      return { items, skippedCount: staleEntries.length, staleEntries };
    };

    const missing = [...targets.values()].filter(
      (target) => !cacheRef.current.has(target.key),
    );

    if (missing.length === 0) {
      const assembled = assemble();
      setState({ status: "success", ...assembled, error: null });
      return;
    }

    const controller = new AbortController();
    setState({ status: "loading", items: [], error: null, skippedCount: 0, staleEntries: [] });

    Promise.all(
      missing.map(async (target) => {
        const payload = await fetchChapterQuestions(
          target.courseId,
          target.chapterId,
          controller.signal,
        );
        cacheRef.current.set(target.key, payload.questions);
      }),
    )
      .then(() => {
        if (controller.signal.aborted) return;
        const assembled = assemble();
        setState({ status: "success", ...assembled, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({
          status: "error",
          items: [],
          error: getErrorMessage(error),
          skippedCount: 0,
          staleEntries: [],
        });
      });

    return () => controller.abort();
  }, [entries, courses, attempt]);

  const retry = useCallback(() => {
    cacheRef.current.clear();
    setAttempt((value) => value + 1);
  }, []);

  return { ...state, retry };
}
