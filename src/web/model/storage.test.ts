import { describe, expect, it } from "vitest";
import {
  LAST_SELECTION_STORAGE_KEY,
  LEGACY_LAST_COURSE_STORAGE_KEY,
  getBrowserStorage,
  parseStoredSelection,
  readStoredSelection,
  writeStoredSelection,
  type StorageLike,
} from "./storage";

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

describe("parseStoredSelection", () => {
  it("parses the current JSON format", () => {
    expect(parseStoredSelection('{"courseId":"biomechanics","chapterId":"ch-1"}')).toEqual({
      courseId: "biomechanics",
      chapterId: "ch-1",
    });
    expect(parseStoredSelection('{"courseId":"biomechanics","chapterId":null}')).toEqual({
      courseId: "biomechanics",
      chapterId: null,
    });
  });

  it("rejects malformed or incomplete values", () => {
    expect(parseStoredSelection(null)).toBeNull();
    expect(parseStoredSelection("")).toBeNull();
    expect(parseStoredSelection("biomechanics")).toBeNull();
    expect(parseStoredSelection("{bad json")).toBeNull();
    expect(parseStoredSelection("[]")).toBeNull();
    expect(parseStoredSelection("{}")).toBeNull();
    expect(parseStoredSelection('{"courseId":"   "}')).toBeNull();
    expect(parseStoredSelection('{"courseId":"a","chapterId":42}')).toBeNull();
    expect(parseStoredSelection('{"courseId":"a","chapterId":"  "}')).toBeNull();
  });
});

describe("readStoredSelection", () => {
  it("reads the current key", () => {
    const storage = memoryStorage({
      [LAST_SELECTION_STORAGE_KEY]: JSON.stringify({ courseId: "course-a", chapterId: "ch-2" }),
    });
    expect(readStoredSelection(storage)).toEqual({ courseId: "course-a", chapterId: "ch-2" });
  });

  it("falls back to the legacy plain course id", () => {
    const storage = memoryStorage({ [LEGACY_LAST_COURSE_STORAGE_KEY]: "biomechanics" });
    expect(readStoredSelection(storage)).toEqual({ courseId: "biomechanics", chapterId: null });
  });

  it("prefers the new key over the legacy one", () => {
    const storage = memoryStorage({
      [LAST_SELECTION_STORAGE_KEY]: JSON.stringify({ courseId: "new-course", chapterId: "ch-1" }),
      [LEGACY_LAST_COURSE_STORAGE_KEY]: "old-course",
    });
    expect(readStoredSelection(storage)).toEqual({ courseId: "new-course", chapterId: "ch-1" });
  });

  it("falls back to the legacy key when the new value is corrupt", () => {
    const storage = memoryStorage({
      [LAST_SELECTION_STORAGE_KEY]: "{corrupt",
      [LEGACY_LAST_COURSE_STORAGE_KEY]: "legacy-course",
    });
    expect(readStoredSelection(storage)).toEqual({ courseId: "legacy-course", chapterId: null });
  });

  it("returns null when nothing is remembered", () => {
    expect(readStoredSelection(null)).toBeNull();
    expect(readStoredSelection(undefined)).toBeNull();
    expect(readStoredSelection(memoryStorage())).toBeNull();
    expect(readStoredSelection(memoryStorage({ [LAST_SELECTION_STORAGE_KEY]: "" }))).toBeNull();
    expect(
      readStoredSelection(memoryStorage({ [LEGACY_LAST_COURSE_STORAGE_KEY]: "   " })),
    ).toBeNull();
  });

  it("never throws when storage is blocked", () => {
    const throwing: StorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readStoredSelection(throwing)).toBeNull();
  });
});

describe("writeStoredSelection", () => {
  it("writes a JSON selection under the current key", () => {
    const storage = memoryStorage();
    writeStoredSelection(storage, { courseId: "course-a", chapterId: "ch-2" });
    expect(storage.entries.get(LAST_SELECTION_STORAGE_KEY)).toBe(
      JSON.stringify({ courseId: "course-a", chapterId: "ch-2" }),
    );
    expect(readStoredSelection(storage)).toEqual({ courseId: "course-a", chapterId: "ch-2" });
  });

  it("round-trips the all-chapters view", () => {
    const storage = memoryStorage();
    writeStoredSelection(storage, { courseId: "course-a", chapterId: null });
    expect(readStoredSelection(storage)).toEqual({ courseId: "course-a", chapterId: null });
  });

  it("never throws when storage is blocked or absent", () => {
    const throwing: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => writeStoredSelection(throwing, { courseId: "a", chapterId: null })).not.toThrow();
    expect(() => writeStoredSelection(null, { courseId: "a", chapterId: null })).not.toThrow();
  });
});

describe("getBrowserStorage", () => {
  it("has no browser storage while running under node", () => {
    expect(getBrowserStorage()).toBeNull();
  });
});
