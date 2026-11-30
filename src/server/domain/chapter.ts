import type { ChapterMeta, Question } from "@shared/contract";

/** A fully validated chapter: metadata plus its questions. */
export interface Chapter {
  meta: ChapterMeta;
  questions: Question[];
}

/** Chapter ids double as chapter file names (kebab-case, lower-case ASCII). */
export const CHAPTER_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const CHAPTER_FILE_SUFFIX = ".json";

export function isValidChapterId(value: string): boolean {
  return CHAPTER_ID_PATTERN.test(value);
}

/** `chapters/01-basics.json` → `01-basics`. */
export function chapterIdFromFileName(fileName: string): string {
  return fileName.endsWith(CHAPTER_FILE_SUFFIX)
    ? fileName.slice(0, -CHAPTER_FILE_SUFFIX.length)
    : fileName;
}
