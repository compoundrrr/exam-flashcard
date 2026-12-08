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
  /** Unique within its chapter. Kebab-case is recommended. */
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

/** Contents of `data/courses/<course-id>/chapters/<chapter-id>.json`. */
export interface ChapterMeta {
  /** Must match the chapter file name (without `.json`) and match /^[a-z0-9][a-z0-9-]*$/. */
  id: string;
  title: string;
  description?: string;
  /** Manual ordering inside the course, ascending. Falls back to id order. */
  order?: number;
}

/** One chapter as returned by `GET /api/courses` (questions excluded). */
export interface ChapterSummary extends ChapterMeta {
  questionCount: number;
}

/** One course as returned by `GET /api/courses`. */
export interface CourseSummary extends CourseMeta {
  /** Total questions across all valid chapters. */
  questionCount: number;
  chapterCount: number;
  /** Valid chapters, already sorted for display. Add a chapter file to extend a course. */
  chapters: ChapterSummary[];
}

/** A non-fatal problem found while loading a course directory or chapter file. */
export interface DataWarning {
  courseId: string;
  /** Present when the warning belongs to one chapter file. */
  chapterId?: string;
  message: string;
}

export interface CoursesResponse {
  courses: CourseSummary[];
  warnings: DataWarning[];
}

/**
 * A question returned by the all-chapters endpoint, tagged with the chapter it
 * came from. The tag lets the client identify each question for the mistake
 * notebook, even when several chapters are flattened into one list.
 */
export interface ChapterQuestion extends Question {
  chapterId: string;
  chapterTitle: string;
}

/** All questions of a course across its valid chapters (`chapterId: null` view). */
export interface CourseQuestionsResponse {
  course: CourseMeta;
  questions: ChapterQuestion[];
}

/** Questions of one chapter. */
export interface ChapterQuestionsResponse {
  course: CourseMeta;
  chapter: ChapterSummary;
  questions: Question[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
  };
}
