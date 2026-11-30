/** Error codes exposed through the JSON API (`{ error: { code, message } }`). */
export type ErrorCode = "NOT_FOUND" | "BAD_REQUEST" | "INTERNAL_ERROR";

/**
 * Base class for errors with a predictable API representation.
 * Domain code stays HTTP-agnostic; the HTTP layer maps subclasses to statuses.
 */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

/** A course directory that is missing, named incorrectly or has no usable chapters. */
export class CourseNotFoundError extends AppError {
  constructor(courseId: string, reason?: string) {
    super(
      "NOT_FOUND",
      reason === undefined || reason.length === 0
        ? `未找到课程「${courseId}」`
        : `未找到课程「${courseId}」：${reason}`,
    );
    this.name = "CourseNotFoundError";
  }
}

/** A chapter file that is missing or contains invalid data. */
export class ChapterNotFoundError extends AppError {
  constructor(courseId: string, chapterId: string, reason?: string) {
    super(
      "NOT_FOUND",
      reason === undefined || reason.length === 0
        ? `未找到章节「${chapterId}」（课程「${courseId}」）`
        : `未找到章节「${chapterId}」（课程「${courseId}」）：${reason}`,
    );
    this.name = "ChapterNotFoundError";
  }
}
