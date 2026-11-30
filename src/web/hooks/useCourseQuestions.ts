import { useCallback, useEffect, useState } from "react";
import type { CourseQuestionsResponse } from "@shared/contract";
import { fetchCourseQuestions, getErrorMessage, isAbortError } from "../api/client";
import type { ResourceStatus } from "./useCourses";

export interface CourseQuestionsResource {
  status: ResourceStatus;
  data: CourseQuestionsResponse | null;
  error: string | null;
  retry: () => void;
}

/**
 * Load `GET /api/courses/:id/questions`.
 *
 * Aborts the in-flight request when the course changes or the component
 * unmounts, which also prevents a slow response for a previous course from
 * overwriting the current one.
 */
export function useCourseQuestions(courseId: string | null): CourseQuestionsResource {
  const [state, setState] = useState<Omit<CourseQuestionsResource, "retry">>({
    status: "loading",
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!courseId) {
      setState({ status: "loading", data: null, error: null });
      return;
    }

    const controller = new AbortController();
    setState({ status: "loading", data: null, error: null });
    fetchCourseQuestions(courseId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: "success", data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ status: "error", data: null, error: getErrorMessage(error) });
      });
    return () => controller.abort();
  }, [courseId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, retry };
}
