import type {
  CourseQuestionsResponse,
  CourseSummary,
  CoursesResponse,
} from "@shared/contract";
import type { Course } from "../domain/course";
import type { CourseRepository } from "./courseRepository";

/** HTTP-facing use cases implemented by {@link CourseService}. */
export interface CourseServicePort {
  listCourses(): Promise<CoursesResponse>;
  getCourseQuestions(courseId: string): Promise<CourseQuestionsResponse>;
}

/** Application service: maps validated courses to the shared contract DTOs. */
export class CourseService implements CourseServicePort {
  constructor(private readonly repository: CourseRepository) {}

  async listCourses(): Promise<CoursesResponse> {
    const { courses, warnings } = await this.repository.listCourses();
    return {
      courses: courses.map(toCourseSummary).sort(compareCourseSummaries),
      warnings,
    };
  }

  async getCourseQuestions(courseId: string): Promise<CourseQuestionsResponse> {
    const course = await this.repository.getCourse(courseId);
    return { course: course.meta, questions: course.questions };
  }
}

export function toCourseSummary(course: Course): CourseSummary {
  return { ...course.meta, questionCount: course.questions.length };
}

/** Manual `order` first (ascending), then title, then id for a stable order. */
export function compareCourseSummaries(left: CourseSummary, right: CourseSummary): number {
  const leftOrder = left.order ?? Number.POSITIVE_INFINITY;
  const rightOrder = right.order ?? Number.POSITIVE_INFINITY;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  const byTitle = left.title.localeCompare(right.title, "zh-Hans-CN");
  if (byTitle !== 0) return byTitle;
  return left.id.localeCompare(right.id);
}
