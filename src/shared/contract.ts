/**
 * Shared contract between the HTTP server and the web client.
 *
 * This module must stay free of Node/DOM dependencies: it is imported by the
 * backend, the frontend bundle and the test suite alike.
 */

export const QUESTION_TYPES = ["single", "multiple", "judge"] as const;

export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Human-readable labels used by the UI (and validation error messages). */
export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single: "单选题",
  multiple: "多选题",
  judge: "判断题",
};

/** Option keys used by choice questions by convention. */
export const CHOICE_OPTION_KEYS = ["A", "B", "C", "D"] as const;

/** Option keys used by true/false questions. */
export const JUDGE_OPTION_KEYS = ["T", "F"] as const;

export interface QuestionOption {
  /** Stable key. Choice questions use A–D; judge questions use T/F. */
  key: string;
  text: string;
}

export interface Question {
  /** Unique within its course. Kebab-case is recommended. */
  id: string;
  type: QuestionType;
  /** Question stem / 题干. Newlines are preserved by the UI. */
  stem: string;
  /** Exactly 4 options for single/multiple, exactly 2 (T/F) for judge. */
  options: QuestionOption[];
  /** Keys of the correct option(s). Single: 1 key, multiple: ≥2 keys, judge: 1 key. */
  answer: string[];
  /** Solution text / 解析. Newlines are preserved by the UI. */
  explanation: string;
  /** Optional knowledge point tags, e.g. ["第4章", "骨力学"]. */
  tags?: string[];
}

/** Contents of `data/courses/<course-id>/course.json`. */
export interface CourseMeta {
  /** Must match the directory name and match /^[a-z0-9][a-z0-9-]*$/. */
  id: string;
  title: string;
  description?: string;
  /** ISO date (YYYY-MM-DD) of the final exam, if known. */
  examDate?: string;
  /** Manual ordering in the course list (ascending). Defaults to title order. */
  order?: number;
  /** Optional accent color for the selected course, e.g. "#3f6f5f". */
  accentColor?: string;
}

/** One course as returned by `GET /api/courses`. */
export interface CourseSummary extends CourseMeta {
  questionCount: number;
}

/** A non-fatal problem found while loading a course directory. */
export interface DataWarning {
  courseId: string;
  message: string;
}

export interface CoursesResponse {
  courses: CourseSummary[];
  warnings: DataWarning[];
}

export interface CourseQuestionsResponse {
  course: CourseMeta;
  questions: Question[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
