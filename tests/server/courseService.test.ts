import { describe, expect, it } from "vitest";
import type { CourseRepository } from "../../src/server/application/courseRepository";
import {
  compareCourseSummaries,
  CourseService,
  toCourseSummary,
} from "../../src/server/application/courseService";
import type { Course } from "../../src/server/domain/course";
import { CourseNotFoundError } from "../../src/server/domain/errors";
import { courseMeta, singleQuestion } from "./helpers";

function course(id: string, overrides: Partial<Course> = {}): Course {
  return {
    meta: courseMeta(id),
    questions: [singleQuestion(`${id}-q1`)],
    ...overrides,
  };
}

function fakeRepository(courses: Course[]): CourseRepository {
  return {
    listCourses: async () => ({
      courses,
      warnings: [{ courseId: "broken", message: "数据无效：boom" }],
    }),
    getCourse: async (courseId: string) => {
      const found = courses.find((candidate) => candidate.meta.id === courseId);
      if (found === undefined) throw new CourseNotFoundError(courseId);
      return found;
    },
  };
}

describe("CourseService", () => {
  it("listCourses 生成 CourseSummary（含 questionCount）并透传 warnings", async () => {
    const service = new CourseService(
      fakeRepository([
        course("alpha", {
          meta: courseMeta("alpha", { title: "阿尔法" }),
          questions: [singleQuestion("a1"), singleQuestion("a2")],
        }),
      ]),
    );

    const response = await service.listCourses();

    expect(response.courses).toHaveLength(1);
    expect(response.courses[0]).toMatchObject({
      id: "alpha",
      title: "阿尔法",
      questionCount: 2,
    });
    expect(response.warnings).toEqual([{ courseId: "broken", message: "数据无效：boom" }]);
  });

  it("按 order 升序排列，无 order 的课程排在后面并按标题排序", async () => {
    const service = new CourseService(
      fakeRepository([
        course("z-no-order", { meta: courseMeta("z-no-order", { title: "Zeta" }) }),
        course("a-no-order", { meta: courseMeta("a-no-order", { title: "Alpha" }) }),
        course("ordered-2", { meta: courseMeta("ordered-2", { title: "Second", order: 2 }) }),
        course("ordered-1", { meta: courseMeta("ordered-1", { title: "First", order: 1 }) }),
      ]),
    );

    const response = await service.listCourses();

    expect(response.courses.map((summary) => summary.id)).toEqual([
      "ordered-1",
      "ordered-2",
      "a-no-order",
      "z-no-order",
    ]);
  });

  it("getCourseQuestions 返回元数据与题目", async () => {
    const service = new CourseService(fakeRepository([course("alpha")]));

    const response = await service.getCourseQuestions("alpha");

    expect(response.course.id).toBe("alpha");
    expect(response.questions.map((question) => question.id)).toEqual(["alpha-q1"]);
  });

  it("getCourseQuestions 透传 NotFound", async () => {
    const service = new CourseService(fakeRepository([]));

    await expect(service.getCourseQuestions("missing")).rejects.toBeInstanceOf(CourseNotFoundError);
  });

  it("toCourseSummary / compareCourseSummaries 为纯函数", () => {
    const summary = toCourseSummary(course("alpha"));
    expect(summary.questionCount).toBe(1);

    const ordered = [summary, { ...summary, id: "beta", title: "Beta", order: -1 }].sort(
      compareCourseSummaries,
    );
    expect(ordered.map((item) => item.id)).toEqual(["beta", "alpha"]);
  });
});
