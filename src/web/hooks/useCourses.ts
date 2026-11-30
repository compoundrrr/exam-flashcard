import { useCallback, useEffect, useState } from "react";
import type { CoursesResponse } from "@shared/contract";
import { fetchCourses, getErrorMessage, isAbortError } from "../api/client";

export type ResourceStatus = "loading" | "success" | "error";

export interface CoursesResource {
  status: ResourceStatus;
  data: CoursesResponse | null;
  error: string | null;
  retry: () => void;
}

/** Load `GET /api/courses`, keeping loading/error state and a retry hook. */
export function useCourses(): CoursesResource {
  const [state, setState] = useState<Omit<CoursesResource, "retry">>({
    status: "loading",
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading", data: null, error: null });
    fetchCourses(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ status: "success", data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ status: "error", data: null, error: getErrorMessage(error) });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { ...state, retry };
}
