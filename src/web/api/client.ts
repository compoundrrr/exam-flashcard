/**
 * Typed fetch helpers for the local flashcard API.
 *
 * All requests are same-origin relative URLs (Vite proxies `/api` during
 * development, the Express server serves the built bundle in production).
 */
import type {
  ApiErrorBody,
  ChapterQuestion,
  ChapterQuestionsResponse,
  ChapterSummary,
  CourseQuestionsResponse,
  CoursesResponse,
} from "@shared/contract";

export interface ApiErrorOptions {
  code: string;
  status: number;
  cause?: unknown;
}

/** Error with a user-facing Chinese message plus the API error code/status. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, options: ApiErrorOptions) {
    super(message, { cause: options.cause });
    this.name = "ApiError";
    this.code = options.code;
    this.status = options.status;
  }
}

export function isAbortError(error: unknown): boolean {
  if (typeof DOMException !== "undefined" && error instanceof DOMException) {
    return error.name === "AbortError";
  }
  return error instanceof Error && error.name === "AbortError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (!isRecord(value) || !isRecord(value.error)) return false;
  return typeof value.error.code === "string" && typeof value.error.message === "string";
}

function isChapterSummary(value: unknown): value is ChapterSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.questionCount === "number"
  );
}

function isCourseSummary(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.questionCount === "number" &&
    typeof value.chapterCount === "number" &&
    Array.isArray(value.chapters) &&
    value.chapters.every(isChapterSummary)
  );
}

function isCoursesResponse(value: unknown): value is CoursesResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.courses) &&
    value.courses.every(isCourseSummary) &&
    Array.isArray(value.warnings)
  );
}

function isChapterQuestion(value: unknown): value is ChapterQuestion {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.type === "string" &&
    typeof value.stem === "string" &&
    Array.isArray(value.options) &&
    Array.isArray(value.answer) &&
    typeof value.explanation === "string" &&
    typeof value.chapterId === "string" &&
    typeof value.chapterTitle === "string"
  );
}

function isCourseQuestionsResponse(value: unknown): value is CourseQuestionsResponse {
  return (
    isRecord(value) &&
    isRecord(value.course) &&
    typeof value.course.id === "string" &&
    typeof value.course.title === "string" &&
    Array.isArray(value.questions) &&
    value.questions.every(isChapterQuestion)
  );
}

function isChapterQuestionsResponse(value: unknown): value is ChapterQuestionsResponse {
  return (
    isRecord(value) &&
    isRecord(value.course) &&
    typeof value.course.id === "string" &&
    isChapterSummary(value.chapter) &&
    Array.isArray(value.questions)
  );
}

/** User-facing message for any error thrown by this module (or a fallback). */
export function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return "加载失败，请稍后重试。";
}

async function requestJson(path: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    throw new ApiError("无法连接本地题库服务，请确认后端已启动后重试。", {
      code: "NETWORK_ERROR",
      status: 0,
      cause: error,
    });
  }

  let payload: unknown = null;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    payload = null;
  }

  if (!response.ok) {
    if (isApiErrorBody(payload)) {
      throw new ApiError(payload.error.message, {
        code: payload.error.code,
        status: response.status,
      });
    }
    // Vite's dev proxy answers 502/503/504 when the API process is not running.
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new ApiError("无法连接本地题库服务，请确认后端已启动后重试。", {
        code: "NETWORK_ERROR",
        status: response.status,
      });
    }
    throw new ApiError(`请求失败（HTTP ${response.status}）。`, {
      code: "HTTP_ERROR",
      status: response.status,
    });
  }

  return payload;
}

export async function fetchCourses(signal?: AbortSignal): Promise<CoursesResponse> {
  const payload = await requestJson("/api/courses", signal);
  if (!isCoursesResponse(payload)) {
    throw new ApiError("课程列表返回了无法识别的数据格式。", {
      code: "INVALID_RESPONSE",
      status: 0,
    });
  }
  return payload;
}

export async function fetchCourseQuestions(
  courseId: string,
  signal?: AbortSignal,
): Promise<CourseQuestionsResponse> {
  const payload = await requestJson(
    `/api/courses/${encodeURIComponent(courseId)}/questions`,
    signal,
  );
  if (!isCourseQuestionsResponse(payload)) {
    throw new ApiError("题目数据返回了无法识别的数据格式。", {
      code: "INVALID_RESPONSE",
      status: 0,
    });
  }
  return payload;
}

export async function fetchChapterQuestions(
  courseId: string,
  chapterId: string,
  signal?: AbortSignal,
): Promise<ChapterQuestionsResponse> {
  const payload = await requestJson(
    `/api/courses/${encodeURIComponent(courseId)}/chapters/${encodeURIComponent(chapterId)}/questions`,
    signal,
  );
  if (!isChapterQuestionsResponse(payload)) {
    throw new ApiError("章节题目数据返回了无法识别的数据格式。", {
      code: "INVALID_RESPONSE",
      status: 0,
    });
  }
  return payload;
}
