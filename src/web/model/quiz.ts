/**
 * Pure quiz logic shared by the flashcard UI and its unit tests.
 *
 * Nothing in this module touches the DOM, fetch or React: selection semantics,
 * answer checking, label formatting and progress math all live here so they can
 * be reasoned about (and tested) in isolation.
 */
import type { Question, QuestionType } from "@shared/contract";

/** Result once the answer has been revealed. */
export type AnswerVerdict = "correct" | "incorrect" | "unanswered";

/**
 * Visual feedback for one option after the answer was revealed.
 * - `correct`: a correct option that the user also selected
 * - `missed`:  a correct option the user did not select
 * - `wrong`:   an incorrect option the user selected
 */
export type OptionStatus = "correct" | "missed" | "wrong";

/** Only multiple-choice questions allow more than one selected key. */
export function isMultiAnswer(type: QuestionType): boolean {
  return type === "multiple";
}

/**
 * Apply a click / key press to the selected keys.
 *
 * - single & judge: replace the selection (radio semantics)
 * - multiple: toggle the key, preserving the order keys were chosen in
 */
export function toggleSelection(
  question: Pick<Question, "type">,
  selected: readonly string[],
  key: string,
): string[] {
  if (isMultiAnswer(question.type)) {
    return selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key];
  }
  return [key];
}

/** True when the selected keys are exactly the correct answer. */
export function isSelectionCorrect(
  question: Pick<Question, "answer">,
  selected: readonly string[],
): boolean {
  if (selected.length !== question.answer.length) return false;
  if (new Set(selected).size !== selected.length) return false;
  const answer = new Set(question.answer);
  return selected.every((key) => answer.has(key));
}

/** Human verdict shown in the answer panel. */
export function getVerdict(
  question: Pick<Question, "answer">,
  selected: readonly string[],
): AnswerVerdict {
  if (selected.length === 0) return "unanswered";
  return isSelectionCorrect(question, selected) ? "correct" : "incorrect";
}

/** Feedback for a single option after the answer was revealed. */
export function getOptionStatus(
  question: Pick<Question, "answer">,
  selected: readonly string[],
  key: string,
): OptionStatus | null {
  const isCorrectKey = question.answer.includes(key);
  const isSelected = selected.includes(key);
  if (isCorrectKey) return isSelected ? "correct" : "missed";
  return isSelected ? "wrong" : null;
}

/** Sort keys in the order the options are displayed (unknown keys go last). */
export function sortKeysByOptionOrder(
  question: Pick<Question, "options">,
  keys: readonly string[],
): string[] {
  const order = new Map(question.options.map((option, index) => [option.key, index] as const));
  return [...keys].sort(
    (left, right) =>
      (order.get(left) ?? Number.MAX_SAFE_INTEGER) - (order.get(right) ?? Number.MAX_SAFE_INTEGER),
  );
}

/**
 * Format one key for display. Judge questions show their option text next to
 * the T/F key (e.g. `T（正确）`); choice questions stay compact (`A`).
 */
export function formatOptionKey(question: Pick<Question, "type" | "options">, key: string): string {
  const option = question.options.find((item) => item.key === key);
  if (!option) return key;
  return question.type === "judge" ? `${key}（${option.text}）` : key;
}

/** Format a list of answer keys, e.g. `A、C` or `T（正确）`. */
export function formatAnswerKeys(
  question: Pick<Question, "type" | "options" | "answer">,
  keys: readonly string[] = question.answer,
): string {
  const unique = [...new Set(keys)];
  return sortKeysByOptionOrder(question, unique)
    .map((key) => formatOptionKey(question, key))
    .join("、");
}

/**
 * Format an ISO `YYYY-MM-DD` exam date for the course list.
 * Returns `null` for missing/invalid values; the current year is omitted
 * (e.g. `6月18日`) while other years are spelled out (`2027年1月5日`).
 */
export function formatExamDate(
  isoDate: string,
  now: Pick<Date, "getFullYear"> = new Date(),
): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const yearText = match[1];
  const monthText = match[2];
  const dayText = match[3];
  if (!yearText || !monthText || !dayText) return null;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return year === now.getFullYear() ? `${month}月${day}日` : `${year}年${month}月${day}日`;
}

/** Clamp a question index into `[0, total - 1]` (or 0 for an empty course). */
export function clampIndex(index: number, total: number): number {
  if (!Number.isFinite(index) || total <= 0) return 0;
  return Math.min(Math.max(Math.trunc(index), 0), total - 1);
}

/** Progress of the current question as a 0–100 percentage. */
export function progressPercent(index: number, total: number): number {
  if (total <= 0) return 0;
  return (clampIndex(index, total) + 1) / total * 100;
}

/** Short clock-free label for the question counter, e.g. `第 3 / 8 题`. */
export function formatQuestionPosition(index: number, total: number): string {
  if (total <= 0) return "第 0 / 0 题";
  return `第 ${clampIndex(index, total) + 1} / ${total} 题`;
}
