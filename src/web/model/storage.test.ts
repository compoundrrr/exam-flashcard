import { describe, expect, it } from "vitest";
import {
  LAST_COURSE_STORAGE_KEY,
  getBrowserStorage,
  readLastCourseId,
  writeLastCourseId,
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

describe("last course storage", () => {
  it("reads a previously stored course id", () => {
    const storage = memoryStorage({ [LAST_COURSE_STORAGE_KEY]: "biomechanics" });
    expect(readLastCourseId(storage)).toBe("biomechanics");
  });

  it("returns null for empty or missing values", () => {
    expect(readLastCourseId(null)).toBeNull();
    expect(readLastCourseId(undefined)).toBeNull();
    expect(readLastCourseId(memoryStorage())).toBeNull();
    expect(readLastCourseId(memoryStorage({ [LAST_COURSE_STORAGE_KEY]: "   " }))).toBeNull();
  });

  it("writes the selected course id", () => {
    const storage = memoryStorage();
    writeLastCourseId(storage, "medical-electronics");
    expect(storage.entries.get(LAST_COURSE_STORAGE_KEY)).toBe("medical-electronics");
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
    expect(readLastCourseId(throwing)).toBeNull();
    expect(() => writeLastCourseId(throwing, "biomechanics")).not.toThrow();
    expect(() => writeLastCourseId(null, "biomechanics")).not.toThrow();
  });

  it("has no browser storage while running under node", () => {
    expect(getBrowserStorage()).toBeNull();
  });
});
