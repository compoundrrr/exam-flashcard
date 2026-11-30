import type { CourseMeta, DataWarning } from "@shared/contract";
import type { Chapter } from "../domain/chapter";
import type { Course } from "../domain/course";

/** Result of a full repository scan: valid courses plus non-fatal data warnings. */
export interface CourseListResult {
  courses: Course[];
  warnings: DataWarning[];
}

/** One validated chapter plus its course metadata (for the single-chapter API). */
export interface ChapterResult {
  course: CourseMeta;
  chapter: Chapter;
}

/**
 * Port for course/chapter persistence.
 * Implemented by `infrastructure/fileCourseRepository.ts`; the application layer
 * only depends on this interface so storage can be swapped or faked in tests.
 */
export interface CourseRepository {
  /**
   * Load every course. Invalid courses / chapters must be reported in
   * `warnings` (never thrown), so one broken chapter cannot break the API.
   */
  listCourses(): Promise<CourseListResult>;
  /** Load a single course with its valid chapters. Throws `CourseNotFoundError` when unusable. */
  getCourse(courseId: string): Promise<Course>;
  /** Load one chapter. Throws `ChapterNotFoundError` when missing or invalid. */
  getChapter(courseId: string, chapterId: string): Promise<ChapterResult>;
}
