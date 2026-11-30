/** Persist the last course/chapter selection in localStorage, failing silently. */
import type { QuestionSelection } from "./selection";

/** Current format: JSON `{ courseId, chapterId }`. */
export const LAST_SELECTION_STORAGE_KEY = "exam-flashcards:last-selection";
/** Previous version stored only a course id; still read once for migration. */
export const LEGACY_LAST_COURSE_STORAGE_KEY = "exam-flashcards:last-course";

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

function normalizeSelection(value: unknown): QuestionSelection | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const courseId = typeof record.courseId === "string" ? record.courseId.trim() : "";
  if (!courseId) return null;

  const rawChapter = record.chapterId;
  if (rawChapter === null || rawChapter === undefined) return { courseId, chapterId: null };
  if (typeof rawChapter !== "string") return null;
  const chapterId = rawChapter.trim();
  if (!chapterId) return null;
  return { courseId, chapterId };
}

/** Parse the JSON stored under the new key; `null` for malformed/legacy values. */
export function parseStoredSelection(raw: string | null | undefined): QuestionSelection | null {
  if (!raw) return null;
  try {
    return normalizeSelection(JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

/**
 * Read the remembered selection.
 *
 * New key first; when it is missing or unusable, fall back to the legacy
 * plain-course-id key (interpreted as the all-chapters view).
 */
export function readStoredSelection(storage: StorageLike | null | undefined): QuestionSelection | null {
  if (!storage) return null;

  try {
    const stored = parseStoredSelection(storage.getItem(LAST_SELECTION_STORAGE_KEY));
    if (stored) return stored;
  } catch {
    // Fall through to the legacy key.
  }

  try {
    const legacyCourseId = storage.getItem(LEGACY_LAST_COURSE_STORAGE_KEY)?.trim();
    if (legacyCourseId) return { courseId: legacyCourseId, chapterId: null };
  } catch {
    // Storage can be unavailable; persistence is optional.
  }
  return null;
}

export function writeStoredSelection(
  storage: StorageLike | null | undefined,
  selection: QuestionSelection,
): void {
  if (!storage || !selection.courseId) return;
  try {
    storage.setItem(
      LAST_SELECTION_STORAGE_KEY,
      JSON.stringify({ courseId: selection.courseId, chapterId: selection.chapterId }),
    );
  } catch {
    // Storage can be unavailable (private mode, quota); persistence is optional.
  }
}
