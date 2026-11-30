import { describe, expect, it } from "vitest";
import { resolveQuizShortcut } from "./keyboard";

const noModifiers = { ctrlKey: false, metaKey: false, altKey: false };

describe("resolveQuizShortcut", () => {
  it("maps horizontal arrows to question navigation", () => {
    expect(resolveQuizShortcut({ ...noModifiers, key: "ArrowLeft" }, 4)).toEqual({ type: "prev" });
    expect(resolveQuizShortcut({ ...noModifiers, key: "ArrowRight" }, 4)).toEqual({ type: "next" });
  });

  it("maps digit keys to the matching option position", () => {
    expect(resolveQuizShortcut({ ...noModifiers, key: "1" }, 4)).toEqual({
      type: "select",
      index: 0,
    });
    expect(resolveQuizShortcut({ ...noModifiers, key: "4" }, 4)).toEqual({
      type: "select",
      index: 3,
    });
    expect(resolveQuizShortcut({ ...noModifiers, key: "2" }, 2)).toEqual({
      type: "select",
      index: 1,
    });
  });

  it("ignores digit keys beyond the visible options", () => {
    expect(resolveQuizShortcut({ ...noModifiers, key: "3" }, 2)).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "4" }, 2)).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "1" }, 0)).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "0" }, 4)).toBeNull();
  });

  it("maps space and enter to the answer toggle", () => {
    expect(resolveQuizShortcut({ ...noModifiers, key: " " }, 4)).toEqual({ type: "toggle-answer" });
    expect(resolveQuizShortcut({ ...noModifiers, key: "Spacebar" }, 4)).toEqual({
      type: "toggle-answer",
    });
    expect(resolveQuizShortcut({ ...noModifiers, key: "Enter" }, 4)).toEqual({
      type: "toggle-answer",
    });
  });

  it("ignores shortcuts while a command modifier is held", () => {
    expect(
      resolveQuizShortcut({ ...noModifiers, key: "ArrowLeft", metaKey: true }, 4),
    ).toBeNull();
    expect(
      resolveQuizShortcut({ ...noModifiers, key: "ArrowRight", ctrlKey: true }, 4),
    ).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "1", altKey: true }, 4)).toBeNull();
  });

  it("ignores unrelated keys", () => {
    expect(resolveQuizShortcut({ ...noModifiers, key: "a" }, 4)).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "Escape" }, 4)).toBeNull();
    expect(resolveQuizShortcut({ ...noModifiers, key: "ArrowUp" }, 4)).toBeNull();
  });
});
