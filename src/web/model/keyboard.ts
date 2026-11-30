/** Keyboard shortcuts for the review screen, resolved as pure commands. */

export type QuizCommand =
  | { type: "prev" }
  | { type: "next" }
  | { type: "select"; index: number }
  | { type: "toggle-answer" };

/** The subset of `KeyboardEvent` the resolver needs (easy to test in node). */
export interface ShortcutKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/**
 * Map a key press to a quiz command.
 *
 * - ← / →      previous / next question
 * - 1–4        select the option at that position
 * - Space/↵    reveal or collapse the answer
 *
 * Returns `null` when the key is not a shortcut or a modifier is held, so the
 * browser keeps its native behaviour.
 */
export function resolveQuizShortcut(
  event: ShortcutKeyEvent,
  optionCount: number,
): QuizCommand | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;

  switch (event.key) {
    case "ArrowLeft":
      return { type: "prev" };
    case "ArrowRight":
      return { type: "next" };
    case " ":
    case "Spacebar":
    case "Enter":
      return { type: "toggle-answer" };
    default:
      break;
  }

  if (/^[1-9]$/.test(event.key)) {
    const index = Number(event.key) - 1;
    return index < optionCount ? { type: "select", index } : null;
  }
  return null;
}
