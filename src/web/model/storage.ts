/** Persist the last opened course in localStorage, failing silently. */

export const LAST_COURSE_STORAGE_KEY = "exam-flashcards:last-course";

/** The tiny part of the Storage API we use (kept injectable for tests). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, or `null` when the browser blocks storage access. */
export function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readLastCourseId(storage: StorageLike | null | undefined): string | null {
  if (!storage) return null;
  try {
    const value = storage.getItem(LAST_COURSE_STORAGE_KEY)?.trim();
    return value ? value : null;
  } catch {
    return null;
  }
}

export function writeLastCourseId(
  storage: StorageLike | null | undefined,
  courseId: string,
): void {
  if (!storage || !courseId) return;
  try {
    storage.setItem(LAST_COURSE_STORAGE_KEY, courseId);
  } catch {
    // Storage can be unavailable (private mode, quota); persistence is optional.
  }
}
