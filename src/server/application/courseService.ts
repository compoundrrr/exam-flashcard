import type {
  ChapterQuestion,
  ChapterQuestionsResponse,
  ChapterSummary,
  CourseQuestionsResponse,
  CourseSummary,
  CoursesResponse,
} from "@shared/contract";
import type { Chapter } from "../domain/chapter";
import type { Course } from "../domain/course";
import type { CourseRepository } from "./courseRepository";

/** HTTP-facing use cases implemented by {@link CourseService}. */
export interface CourseServicePort {
  listCourses(): Promise<CoursesResponse>;
  /** All questions of a course in chapter display order, each tagged with its chapter. */
  getCourseQuestions(courseId: string): Promise<CourseQuestionsResponse>;
  /** Questions (and summary) of one chapter. */
  getChapterQuestions(courseId: string, chapterId: string): Promise<ChapterQuestionsResponse>;
}

/** Application service: maps validated courses/chapters to the shared contract DTOs. */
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
    // Tag each question with its chapter so the client (mistake notebook) can
    // locate it; new objects are created so the single-chapter API stays unchanged.
    const questions: ChapterQuestion[] = sortChapters(course.chapters).flatMap((chapter) =>
      chapter.questions.map((question) => ({
        ...question,
        chapterId: chapter.meta.id,
        chapterTitle: chapter.meta.title,
      })),
    );
    return { course: course.meta, questions };
  }

  async getChapterQuestions(
    courseId: string,
    chapterId: string,
  ): Promise<ChapterQuestionsResponse> {
    const { course, chapter } = await this.repository.getChapter(courseId, chapterId);
    return { course, chapter: toChapterSummary(chapter), questions: chapter.questions };
  }
}

export function toChapterSummary(chapter: Chapter): ChapterSummary {
  return { ...chapter.meta, questionCount: chapter.questions.length };
}

export function toCourseSummary(course: Course): CourseSummary {
  const chapters = sortChapters(course.chapters).map(toChapterSummary);
  const questionCount = chapters.reduce((total, chapter) => total + chapter.questionCount, 0);
  return { ...course.meta, questionCount, chapterCount: chapters.length, chapters };
}

/** Manual `order` first (ascending), then id for a stable order. */
export function compareChapters(left: Chapter, right: Chapter): number {
  const leftOrder = left.meta.order ?? Number.POSITIVE_INFINITY;
  const rightOrder = right.meta.order ?? Number.POSITIVE_INFINITY;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  return left.meta.id.localeCompare(right.meta.id);
}

export function sortChapters(chapters: readonly Chapter[]): Chapter[] {
  return [...chapters].sort(compareChapters);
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
