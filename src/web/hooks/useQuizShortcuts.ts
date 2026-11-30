import { useEffect, useRef } from "react";
import { resolveQuizShortcut, type QuizCommand } from "../model/keyboard";

export interface QuizShortcutHandlers {
  onPrev: () => void;
  onNext: () => void;
  /** Select the option at a zero-based position. */
  onSelectIndex: (index: number) => void;
  onToggleAnswer: () => void;
}

const TEXT_ENTRY_SELECTOR = "input, textarea, select, [contenteditable='true']";
const ACTIVATABLE_SELECTOR =
  "button, a[href], select, textarea, input, summary, [role='button'], [role='link']";

function matchesSelector(target: EventTarget | null, selector: string): boolean {
  return target instanceof Element && target.closest(selector) !== null;
}

/**
 * Global keyboard shortcuts for the review screen.
 *
 * Ignored while typing in a form field. Space/Enter on a focused button or link
 * is left to the browser so native activation keeps working (the option and
 * navigation buttons blur themselves after a mouse click, so pointing-device
 * users still get Space for "reveal answer").
 */
export function useQuizShortcuts(
  handlers: QuizShortcutHandlers,
  optionCount: number,
  enabled: boolean,
): void {
  const handlersRef = useRef(handlers);

  useEffect(() => {
    handlersRef.current = handlers;
  }, [handlers]);

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(event: KeyboardEvent): void {
      if (event.defaultPrevented) return;
      if (matchesSelector(event.target, TEXT_ENTRY_SELECTOR)) return;

      const command: QuizCommand | null = resolveQuizShortcut(event, optionCount);
      if (!command) return;

      const isNativeToggleTarget =
        command.type === "toggle-answer" && matchesSelector(event.target, ACTIVATABLE_SELECTOR);
      if (isNativeToggleTarget) return;

      event.preventDefault();
      switch (command.type) {
        case "prev":
          handlersRef.current.onPrev();
          break;
        case "next":
          handlersRef.current.onNext();
          break;
        case "select":
          handlersRef.current.onSelectIndex(command.index);
          break;
        case "toggle-answer":
          handlersRef.current.onToggleAnswer();
          break;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, optionCount]);
}
