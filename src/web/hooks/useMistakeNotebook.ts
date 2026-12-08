import { useCallback, useEffect, useRef, useState } from "react";
import type { MistakeEntry, MistakeOutcome, MistakeRef } from "../model/mistakes";
import {
  MISTAKES_STORAGE_KEY,
  mistakeKey,
  parseStoredMistakes,
  readStoredMistakes,
  recordMistakeAnswer,
  removeMistakes,
  writeStoredMistakes,
} from "../model/mistakes";
import { getBrowserStorage } from "../model/storage";
import type { AnswerVerdict } from "../model/quiz";

export type MistakeNotebookStatus = "loading" | "ready" | "error";

export interface MistakeNotebookResource {
  status: MistakeNotebookStatus;
  entries: MistakeEntry[];
  /** Live badge count (equals `entries.length`). */
  count: number;
  error: string | null;
  retry: () => void;
  /** Apply the reveal rule and return what changed (for the inline notice). */
  recordAnswer: (ref: MistakeRef, verdict: AnswerVerdict) => MistakeOutcome;
  /** Remove several refs at once (stale/question-deleted pruning). Returns removed count. */
  removeEntries: (refs: readonly MistakeRef[]) => number;
  isInNotebook: (ref: MistakeRef) => boolean;
}

/**
 * localStorage-backed mistake notebook.
 *
 * The notebook is read once on mount (and on retry) and written after every
 * change, so the sidebar badge and persistence stay in sync with the answer
 * flow. A storage event keeps multiple tabs consistent.
 */
export function useMistakeNotebook(): MistakeNotebookResource {
  const [entries, setEntries] = useState<MistakeEntry[]>([]);
  const [status, setStatus] = useState<MistakeNotebookStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const entriesRef = useRef<MistakeEntry[]>([]);

  useEffect(() => {
    try {
      const stored = readStoredMistakes(getBrowserStorage());
      entriesRef.current = stored;
      setEntries(stored);
      setStatus("ready");
      setError(null);
    } catch {
      setStatus("error");
      setError("错题本数据读取失败，请检查浏览器存储后重试。");
    }
  }, [attempt]);

  // Persist after the initial read and on every change.
  useEffect(() => {
    if (status !== "ready") return;
    writeStoredMistakes(getBrowserStorage(), entries);
  }, [entries, status]);

  // Keep tabs in sync when another tab collects/removes mistakes.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== MISTAKES_STORAGE_KEY) return;
      const next = parseStoredMistakes(event.newValue);
      entriesRef.current = next;
      setEntries(next);
      setStatus("ready");
      setError(null);
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const recordAnswer = useCallback(
    (ref: MistakeRef, verdict: AnswerVerdict): MistakeOutcome => {
      const result = recordMistakeAnswer(entriesRef.current, ref, verdict, Date.now());
      if (result.outcome !== "unchanged") {
        entriesRef.current = result.entries;
        setEntries(result.entries);
      }
      return result.outcome;
    },
    [],
  );

  const removeEntries = useCallback((refs: readonly MistakeRef[]): number => {
    if (refs.length === 0) return 0;
    const result = removeMistakes(entriesRef.current, refs);
    if (result.removedCount > 0) {
      entriesRef.current = result.entries;
      setEntries(result.entries);
    }
    return result.removedCount;
  }, []);

  const isInNotebook = useCallback(
    (ref: MistakeRef) => entriesRef.current.some((entry) => mistakeKey(entry) === mistakeKey(ref)),
    [],
  );

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return {
    status,
    entries,
    count: entries.length,
    error,
    retry,
    recordAnswer,
    removeEntries,
    isInNotebook,
  };
}
