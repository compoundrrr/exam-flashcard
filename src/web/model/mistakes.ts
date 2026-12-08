/**
 * Pure mistake-notebook model.
 *
 * A mistake is identified by `{ courseId, chapterId, questionId }`. Entries are
 * kept in insertion order, de-duplicated, and persisted as a JSON array in
 * localStorage. Everything here is side-effect free (apart from the explicit
 * read/write helpers) so the notebook rules can be unit-tested in node.
 */
import type { AnswerVerdict } from "./quiz";
import type { StorageLike } from "./storage";

/** localStorage key for the persisted notebook. */
export const MISTAKES_STORAGE_KEY = "exam-flashcards:mistakes:v1";

export interface MistakeRef {
  courseId: string;
  chapterId: string;
  questionId: string;
}

export interface MistakeEntry extends MistakeRef {
  /** Epoch milliseconds when the question was first collected. */
  addedAt: number;
  /** Epoch milliseconds of the most recent wrong answer. */
  lastWrongAt: number;
}

export type MistakeOutcome = "added" | "removed" | "unchanged";

export interface RecordMistakeResult {
  entries: MistakeEntry[];
  outcome: MistakeOutcome;
}

export interface UpsertMistakeResult {
  entries: MistakeEntry[];
  added: boolean;
}

export interface MistakeChapterGroup {
  courseId: string;
  chapterId: string;
  entries: MistakeEntry[];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Stable identity for a mistake ref/entry. */
export function mistakeKey(ref: Pick<MistakeRef, "courseId" | "chapterId" | "questionId">): string {
  return `${ref.courseId}::${ref.chapterId}::${ref.questionId}`;
}

export function makeMistakeEntry(ref: MistakeRef, now: number = Date.now()): MistakeEntry {
  return {
    courseId: ref.courseId,
    chapterId: ref.chapterId,
    questionId: ref.questionId,
    addedAt: now,
    lastWrongAt: now,
  };
}

/** Parse the stored JSON, skipping malformed items and duplicate refs. */
export function parseStoredMistakes(raw: string | null | undefined): MistakeEntry[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const entries: MistakeEntry[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (
      !isNonEmptyString(record.courseId) ||
      !isNonEmptyString(record.chapterId) ||
      !isNonEmptyString(record.questionId)
    ) {
      continue;
    }
    const ref: MistakeRef = {
      courseId: record.courseId,
      chapterId: record.chapterId,
      questionId: record.questionId,
    };
    const key = mistakeKey(ref);
    if (seen.has(key)) continue;
    seen.add(key);
    const addedAt = isFiniteNumber(record.addedAt) ? record.addedAt : 0;
    const lastWrongAt = isFiniteNumber(record.lastWrongAt) ? record.lastWrongAt : addedAt;
    entries.push({ ...ref, addedAt, lastWrongAt });
  }
  return entries;
}

export function serializeStoredMistakes(entries: readonly MistakeEntry[]): string {
  return JSON.stringify(
    entries.map((entry) => ({
      courseId: entry.courseId,
      chapterId: entry.chapterId,
      questionId: entry.questionId,
      addedAt: entry.addedAt,
      lastWrongAt: entry.lastWrongAt,
    })),
  );
}

/** Read the notebook; storage errors are propagated for the hook to surface. */
export function readStoredMistakes(storage: StorageLike | null | undefined): MistakeEntry[] {
  if (!storage) return [];
  return parseStoredMistakes(storage.getItem(MISTAKES_STORAGE_KEY));
}

export function writeStoredMistakes(
  storage: StorageLike | null | undefined,
  entries: readonly MistakeEntry[],
): void {
  if (!storage) return;
  try {
    storage.setItem(MISTAKES_STORAGE_KEY, serializeStoredMistakes(entries));
  } catch {
    // Storage can be unavailable (private mode/quota); the in-memory notebook
    // keeps working for this session.
  }
}

export function findMistake(
  entries: readonly MistakeEntry[],
  ref: MistakeRef,
): MistakeEntry | undefined {
  const key = mistakeKey(ref);
  return entries.find((entry) => mistakeKey(entry) === key);
}

export function hasMistake(entries: readonly MistakeEntry[], ref: MistakeRef): boolean {
  return findMistake(entries, ref) !== undefined;
}

export function mistakeCount(entries: readonly MistakeEntry[]): number {
  return entries.length;
}

/** Add a ref, or refresh `lastWrongAt` when it is already collected. */
export function upsertMistake(
  entries: readonly MistakeEntry[],
  ref: MistakeRef,
  now: number = Date.now(),
): UpsertMistakeResult {
  const key = mistakeKey(ref);
  const index = entries.findIndex((entry) => mistakeKey(entry) === key);
  if (index === -1) {
    return { entries: [...entries, makeMistakeEntry(ref, now)], added: true };
  }
  const existing = entries[index];
  if (!existing || existing.lastWrongAt >= now) return { entries: [...entries], added: false };
  const next = [...entries];
  next[index] = { ...existing, lastWrongAt: now };
  return { entries: next, added: false };
}

export function removeMistake(
  entries: readonly MistakeEntry[],
  ref: MistakeRef,
): { entries: MistakeEntry[]; removed: boolean } {
  const key = mistakeKey(ref);
  const next = entries.filter((entry) => mistakeKey(entry) !== key);
  return { entries: next, removed: next.length !== entries.length };
}

/**
 * Apply the product rule for one revealed answer:
 * - wrong → collect (or refresh) the question
 * - correct → remove it if present
 * - unanswered → never changes the notebook
 */
export function recordMistakeAnswer(
  entries: readonly MistakeEntry[],
  ref: MistakeRef,
  verdict: AnswerVerdict,
  now: number = Date.now(),
): RecordMistakeResult {
  if (verdict === "incorrect") {
    const result = upsertMistake(entries, ref, now);
    return { entries: result.entries, outcome: result.added ? "added" : "unchanged" };
  }
  if (verdict === "correct") {
    const result = removeMistake(entries, ref);
    return { entries: result.entries, outcome: result.removed ? "removed" : "unchanged" };
  }
  return { entries: [...entries], outcome: "unchanged" };
}

/** Remove a batch of refs (used to prune entries whose questions disappeared). */
export function removeMistakes(
  entries: readonly MistakeEntry[],
  refs: readonly MistakeRef[],
): { entries: MistakeEntry[]; removedCount: number } {
  if (refs.length === 0) return { entries: [...entries], removedCount: 0 };
  const keys = new Set(refs.map((ref) => mistakeKey(ref)));
  const next = entries.filter((entry) => !keys.has(mistakeKey(entry)));
  return { entries: next, removedCount: entries.length - next.length };
}

/**
 * Entries that were NOT resolved among the successfully loaded questions.
 * Only call this after a successful chapter load; network errors must never
 * be mistaken for deleted questions.
 */
export function findStaleMistakes(
  entries: readonly MistakeEntry[],
  resolvedRefs: readonly MistakeRef[],
): MistakeEntry[] {
  const resolvedKeys = new Set(resolvedRefs.map((ref) => mistakeKey(ref)));
  return entries.filter((entry) => !resolvedKeys.has(mistakeKey(entry)));
}

/** Group entries by course+chapter, preserving first-appearance order. */
export function groupMistakesByChapter(
  entries: readonly MistakeEntry[],
): MistakeChapterGroup[] {
  const groups = new Map<string, MistakeChapterGroup>();
  for (const entry of entries) {
    const key = `${entry.courseId}::${entry.chapterId}`;
    const group = groups.get(key);
    if (group) group.entries.push(entry);
    else groups.set(key, { courseId: entry.courseId, chapterId: entry.chapterId, entries: [entry] });
  }
  return [...groups.values()];
}
