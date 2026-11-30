import type { CourseMeta, Question } from "@shared/contract";

/** A fully validated course: metadata plus all of its questions. */
export interface Course {
  meta: CourseMeta;
  questions: Question[];
}

/** Course directory names double as course ids (kebab-case, lower-case ASCII). */
export const COURSE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export function isValidCourseId(value: string): boolean {
  return COURSE_ID_PATTERN.test(value);
}
