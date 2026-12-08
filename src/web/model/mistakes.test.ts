import { describe, expect, it } from "vitest";
import type { AnswerVerdict } from "./quiz";
import {
  MISTAKES_STORAGE_KEY,
  groupMistakesByChapter,
  hasMistake,
  makeMistakeEntry,
  findStaleMistakes,
  mistakeCount,
  mistakeKey,
  parseStoredMistakes,
  removeMistakes,
  readStoredMistakes,
  recordMistakeAnswer,
  removeMistake,
  serializeStoredMistakes,
  upsertMistake,
  writeStoredMistakes,
  type MistakeEntry,
  type MistakeRef,
} from "./mistakes";
import type { StorageLike } from "./storage";

const refA: MistakeRef = { courseId: "immunology", chapterId: "03-antibody", questionId: "q-1" };
const refB: MistakeRef = { courseId: "immunology", chapterId: "05-immune-response", questionId: "q-2" };
const refC: MistakeRef = { courseId: "another-course", chapterId: "ch-1", questionId: "q-3" };

function memoryStorage(initial: Record<string, string> = {}): StorageLike & {
  entries: Map<string, string>;
} {
  const entries = new Map(Object.entries(initial));
  return {
    entries,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      entries.set(key, value);
    },
  };
}

describe("mistake keys", () => {
  it("builds a stable key", () => {
    expect(mistakeKey(refA)).toBe("immunology::03-antibody::q-1");
    expect(mistakeKey({ ...refA })).toBe(mistakeKey(refA));
  });
});

describe("parseStoredMistakes", () => {
  it("parses a valid array in order", () => {
    const entries = parseStoredMistakes(
      JSON.stringify([
        { ...refA, addedAt: 100, lastWrongAt: 200 },
        { ...refB, addedAt: 300, lastWrongAt: 300 },
      ]),
    );
    expect(entries).toEqual([
      { ...refA, addedAt: 100, lastWrongAt: 200 },
      { ...refB, addedAt: 300, lastWrongAt: 300 },
    ]);
  });

  it("returns an empty list for missing/corrupt values", () => {
    expect(parseStoredMistakes(null)).toEqual([]);
    expect(parseStoredMistakes(undefined)).toEqual([]);
    expect(parseStoredMistakes("")).toEqual([]);
    expect(parseStoredMistakes("{not json")).toEqual([]);
    expect(parseStoredMistakes("{}")).toEqual([]);
    expect(parseStoredMistakes("null")).toEqual([]);
  });

  it("skips invalid and duplicate entries", () => {
    const entries = parseStoredMistakes(
      JSON.stringify([
        refA,
        { courseId: "", chapterId: "ch", questionId: "q" },
        { courseId: "c", chapterId: 42, questionId: "q" },
        null,
        "text",
        { ...refA, addedAt: 999 },
        { ...refC, addedAt: "bad", lastWrongAt: 12 },
      ]),
    );
    expect(entries).toHaveLength(2);
    expect(entries[0]?.questionId).toBe("q-1");
    expect(entries[1]?.courseId).toBe("another-course");
    expect(entries[1]?.addedAt).toBe(0);
    expect(entries[1]?.lastWrongAt).toBe(12);
  });
});

describe("serialize/sort round-trip", () => {
  it("round-trips entries", () => {
    const entries: MistakeEntry[] = [makeMistakeEntry(refA, 10), makeMistakeEntry(refB, 20)];
    expect(parseStoredMistakes(serializeStoredMistakes(entries))).toEqual(entries);
  });

  it("groups entries by chapter preserving order", () => {
    const entries = [makeMistakeEntry(refA, 1), makeMistakeEntry(refB, 2), makeMistakeEntry(refC, 3)];
    const groups = groupMistakesByChapter(entries);
    expect(groups.map((group) => `${group.courseId}/${group.chapterId}`)).toEqual([
      "immunology/03-antibody",
      "immunology/05-immune-response",
      "another-course/ch-1",
    ]);
    expect(groups[0]?.entries).toHaveLength(1);
  });
});

describe("upsert / remove", () => {
  it("appends new refs and refreshes timestamps on re-add", () => {
    const first = upsertMistake([], refA, 100);
    expect(first.added).toBe(true);
    expect(first.entries[0]?.addedAt).toBe(100);

    const second = upsertMistake(first.entries, refA, 250);
    expect(second.added).toBe(false);
    expect(second.entries).toHaveLength(1);
    expect(second.entries[0]?.addedAt).toBe(100);
    expect(second.entries[0]?.lastWrongAt).toBe(250);

    // A stale timestamp never moves lastWrongAt backwards.
    const third = upsertMistake(second.entries, refA, 200);
    expect(third.entries[0]?.lastWrongAt).toBe(250);
  });

  it("removes entries without touching the input", () => {
    const entries = [makeMistakeEntry(refA), makeMistakeEntry(refB)];
    const result = removeMistake(entries, refA);
    expect(result.removed).toBe(true);
    expect(result.entries.map((entry) => entry.questionId)).toEqual(["q-2"]);
    expect(entries).toHaveLength(2);
    expect(removeMistake(entries, { ...refC }).removed).toBe(false);
    expect(hasMistake(result.entries, refA)).toBe(false);
    expect(hasMistake(result.entries, refB)).toBe(true);
  });

  it("counts entries", () => {
    expect(mistakeCount([makeMistakeEntry(refA)])).toBe(1);
    expect(mistakeCount([])).toBe(0);
  });
});

describe("recordMistakeAnswer rules", () => {
  it("collects wrong answers once (dedupe) and keeps insertion order", () => {
    const first = recordMistakeAnswer([], refA, "incorrect", 100);
    expect(first.outcome).toBe("added");
    expect(first.entries).toHaveLength(1);

    const again = recordMistakeAnswer(first.entries, refA, "incorrect", 150);
    expect(again.outcome).toBe("unchanged");
    expect(again.entries).toHaveLength(1);

    const second = recordMistakeAnswer(again.entries, refB, "incorrect", 200);
    expect(second.outcome).toBe("added");
    expect(second.entries.map((entry) => entry.questionId)).toEqual(["q-1", "q-2"]);
  });

  it("removes only when the answer is correct", () => {
    const collected = recordMistakeAnswer([], refA, "incorrect", 100).entries;
    const correct = recordMistakeAnswer(collected, refA, "correct", 200);
    expect(correct.outcome).toBe("removed");
    expect(correct.entries).toEqual([]);

    const noop = recordMistakeAnswer([], refB, "correct", 300);
    expect(noop.outcome).toBe("unchanged");
    expect(noop.entries).toEqual([]);
  });

  it("never changes the notebook for an unanswered reveal", () => {
    const collected = recordMistakeAnswer([], refA, "incorrect", 100).entries;
    for (const verdict of ["unanswered"] satisfies AnswerVerdict[]) {
      const result = recordMistakeAnswer(collected, refA, verdict, 200);
      expect(result.outcome).toBe("unchanged");
      expect(result.entries).toEqual(collected);
    }
  });
});

describe("batch removal / stale detection", () => {
  it("removes a batch of refs and reports the removed count", () => {
    const entries = [makeMistakeEntry(refA), makeMistakeEntry(refB), makeMistakeEntry(refC)];
    const result = removeMistakes(entries, [refA, refC, { ...refC }]);
    expect(result.removedCount).toBe(2);
    expect(result.entries.map((entry) => entry.questionId)).toEqual(["q-2"]);
    expect(entries).toHaveLength(3);
  });

  it("is a no-op for empty/unknown ref lists", () => {
    const entries = [makeMistakeEntry(refA)];
    expect(removeMistakes(entries, []).removedCount).toBe(0);
    expect(removeMistakes(entries, [{ courseId: "x", chapterId: "y", questionId: "z" }]).removedCount).toBe(0);
  });

  it("finds entries that no resolved question covers, in entry order", () => {
    const entries = [makeMistakeEntry(refA), makeMistakeEntry(refB), makeMistakeEntry(refC)];
    const stale = findStaleMistakes(entries, [refB]);
    expect(stale.map((entry) => entry.questionId)).toEqual(["q-1", "q-3"]);
    expect(findStaleMistakes(entries, [])).toHaveLength(3);
    expect(findStaleMistakes(entries, [refA, refB, refC])).toEqual([]);
  });
});

describe("localStorage helpers", () => {
  it("reads/writes the notebook", () => {
    const storage = memoryStorage();
    const entries = [makeMistakeEntry(refA, 10)];
    writeStoredMistakes(storage, entries);
    expect(JSON.parse(storage.entries.get(MISTAKES_STORAGE_KEY) ?? "[]")).toHaveLength(1);
    expect(readStoredMistakes(storage)).toEqual(entries);
  });

  it("tolerates missing storage and blocked storage", () => {
    expect(readStoredMistakes(null)).toEqual([]);
    expect(() => writeStoredMistakes(null, [])).not.toThrow();
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => readStoredMistakes(throwing)).toThrow();
    expect(() => writeStoredMistakes(throwing, [makeMistakeEntry(refA)])).not.toThrow();
  });

  it("returns an empty notebook when stored JSON is corrupt", () => {
    expect(readStoredMistakes(memoryStorage({ [MISTAKES_STORAGE_KEY]: "{corrupt" }))).toEqual([]);
  });
});
