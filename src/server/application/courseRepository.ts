import type { DataWarning } from "@shared/contract";
import type { Course } from "../domain/course";

/** Result of a full repository scan: valid courses plus non-fatal data warnings. */
export interface CourseListResult {
  courses: Course[];
  warnings: DataWarning[];
}

/**
 * Port for course persistence.
 * Implemented by `infrastructure/fileCourseRepository.ts`; the application layer
 * only depends on this interface so storage can be swapped or faked in tests.
 */
export interface CourseRepository {
  /**
   * Load every course. Invalid course directories must be reported in
   * `warnings` (never thrown), so one broken course cannot break the API.
   */
  listCourses(): Promise<CourseListResult>;
  /** Load a single course. Throws `CourseNotFoundError` when it is missing or invalid. */
  getCourse(courseId: string): Promise<Course>;
}
