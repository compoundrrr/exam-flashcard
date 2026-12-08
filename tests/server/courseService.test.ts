import { describe, expect, it } from "vitest";
import type { CourseRepository } from "../../src/server/application/courseRepository";
import {
  compareCourseSummaries,
  CourseService,
  sortChapters,
  toChapterSummary,
  toCourseSummary,
} from "../../src/server/application/courseService";
import type { Chapter } from "../../src/server/domain/chapter";
import { chapterMeta } from "./helpers";
import type { Course } from "../../src/server/domain/course";
import { ChapterNotFoundError, CourseNotFoundError } from "../../src/server/domain/errors";
import { courseMeta, judgeQuestion, singleQuestion } from "./helpers";

function chapter(
  id: string,
  questions: Chapter["questions"] = [singleQuestion(`${id}-q1`)],
  overrides: Partial<Chapter["meta"]> = {},
): Chapter {
  return { meta: chapterMeta(id, overrides), questions };
}

function course(id: string, chapters: Chapter[], overrides: Partial<Course["meta"]> = {}): Course {
  return { meta: courseMeta(id, overrides), chapters };
}

function fakeRepository(courses: Course[]): CourseRepository {
  return {
    listCourses: async () => ({
      courses,
      warnings: [{ courseId: "broken", message: "数据无效：boom", chapterId: "02-bad" }],
    }),
    getCourse: async (courseId: string) => {
      const found = courses.find((candidate) => candidate.meta.id === courseId);
      if (found === undefined) throw new CourseNotFoundError(courseId);
      return found;
    },
    getChapter: async (courseId: string, chapterId: string) => {
      const found = courses.find((candidate) => candidate.meta.id === courseId);
      if (found === undefined) throw new CourseNotFoundError(courseId);
      const foundChapter = found.chapters.find((candidate) => candidate.meta.id === chapterId);
      if (foundChapter === undefined) throw new ChapterNotFoundError(courseId, chapterId);
      return { course: found.meta, chapter: foundChapter };
    },
  };
}

describe("CourseService.listCourses", () => {
  it("生成含 questionCount / chapterCount / chapters 的课程摘要并透传 warnings", async () => {
    const service = new CourseService(
      fakeRepository([
        course("alpha", [
          chapter("01-basics", [singleQuestion("a1"), judgeQuestion("a2")], { order: 1 }),
          chapter("02-advanced", [singleQuestion("a3")], { order: 2 }),
        ]),
      ]),
    );

    const response = await service.listCourses();

    expect(response.warnings).toEqual([
      { courseId: "broken", message: "数据无效：boom", chapterId: "02-bad" },
    ]);
    expect(response.courses).toHaveLength(1);
    const summary = response.courses[0];
    expect(summary).toMatchObject({ id: "alpha", questionCount: 3, chapterCount: 2 });
    expect(summary?.chapters).toEqual([
      { id: "01-basics", title: "章节 01-basics", order: 1, questionCount: 2 },
      { id: "02-advanced", title: "章节 02-advanced", order: 2, questionCount: 1 },
    ]);
  });

  it("章节按 order 升序，缺少 order 时按 id 排序排在后面", async () => {
    const service = new CourseService(
      fakeRepository([
        course("alpha", [
          chapter("03-no-order", [singleQuestion("c1")]),
          chapter("02-with-order", [singleQuestion("b1")], { order: 2 }),
          chapter("01-no-order", [singleQuestion("a1")]),
          chapter("00-first", [singleQuestion("z1")], { order: 1 }),
        ]),
      ]),
    );

    const response = await service.listCourses();

    expect(response.courses[0]?.chapters.map((summary) => summary.id)).toEqual([
      "00-first",
      "02-with-order",
      "01-no-order",
      "03-no-order",
    ]);
  });

  it("课程列表仍按 course order / title / id 排序", async () => {
    const service = new CourseService(
      fakeRepository([
        course("z-last", [chapter("01-a")], { title: "Zeta" }),
        course("a-first", [chapter("01-a")], { title: "Alpha" }),
        course("ordered", [chapter("01-a")], { title: "First", order: 1 }),
      ]),
    );

    const response = await service.listCourses();

    expect(response.courses.map((summary) => summary.id)).toEqual([
      "ordered",
      "a-first",
      "z-last",
    ]);
  });
});

describe("CourseService.getCourseQuestions", () => {
  it("按章节顺序聚合题目，并给每道题附加 chapterId / chapterTitle", async () => {
    const service = new CourseService(
      fakeRepository([
        course("alpha", [
          chapter("02-later", [singleQuestion("q3")], { order: 2, title: "第 2 章 进阶" }),
          chapter("01-first", [singleQuestion("q1"), judgeQuestion("q2")], {
            order: 1,
            title: "第 1 章 基础",
          }),
        ]),
      ]),
    );

    const response = await service.getCourseQuestions("alpha");

    expect(response.course.id).toBe("alpha");
    expect(response.questions.map((question) => question.id)).toEqual(["q1", "q2", "q3"]);
    expect(
      response.questions.map(({ chapterId, chapterTitle }) => ({ chapterId, chapterTitle })),
    ).toEqual([
      { chapterId: "01-first", chapterTitle: "第 1 章 基础" },
      { chapterId: "01-first", chapterTitle: "第 1 章 基础" },
      { chapterId: "02-later", chapterTitle: "第 2 章 进阶" },
    ]);
    // 原有 Question 字段完整保留（错题本需要整题内容）。
    expect(response.questions[0]).toMatchObject({
      id: "q1",
      type: "single",
      answer: ["A"],
      options: expect.any(Array) as unknown,
      explanation: expect.any(String) as unknown,
    });
    expect(response.questions[1]?.type).toBe("judge");
  });

  it("透传 CourseNotFoundError", async () => {
    const service = new CourseService(fakeRepository([]));

    await expect(service.getCourseQuestions("missing")).rejects.toBeInstanceOf(CourseNotFoundError);
  });
});

describe("CourseService.getChapterQuestions", () => {
  it("返回课程元数据、章节摘要与题目", async () => {
    const service = new CourseService(
      fakeRepository([
        course("alpha", [
          chapter("01-basics", [singleQuestion("q1"), judgeQuestion("q2")], {
            title: "第 1 章",
            order: 1,
          }),
        ]),
      ]),
    );

    const response = await service.getChapterQuestions("alpha", "01-basics");

    expect(response.course.id).toBe("alpha");
    expect(response.chapter).toEqual({
      id: "01-basics",
      title: "第 1 章",
      order: 1,
      questionCount: 2,
    });
    expect(response.questions.map((question) => question.id)).toEqual(["q1", "q2"]);
    // 单章接口保持 Question[]：不能泄漏聚合接口专用的章节标签。
    for (const question of response.questions) {
      expect(question).not.toHaveProperty("chapterId");
      expect(question).not.toHaveProperty("chapterTitle");
    }
  });

  it("透传 ChapterNotFoundError", async () => {
    const service = new CourseService(fakeRepository([course("alpha", [chapter("01-basics")])]));

    await expect(service.getChapterQuestions("alpha", "missing")).rejects.toBeInstanceOf(
      ChapterNotFoundError,
    );
  });
});

describe("纯函数辅助", () => {
  it("toCourseSummary / toChapterSummary 计算题量", () => {
    const summary = toCourseSummary(
      course("alpha", [
        chapter("01-a", [singleQuestion("q1")]),
        chapter("02-b", [singleQuestion("q2"), judgeQuestion("q3")]),
      ]),
    );
    expect(summary.questionCount).toBe(3);
    expect(summary.chapterCount).toBe(2);
    expect(toChapterSummary(chapter("01-a", [singleQuestion("q1")]))).toMatchObject({
      id: "01-a",
      questionCount: 1,
    });
  });

  it("sortChapters 不修改原数组", () => {
    const original = [chapter("02-b"), chapter("01-a")];
    const sorted = sortChapters(original);
    expect(sorted.map((item) => item.meta.id)).toEqual(["01-a", "02-b"]);
    expect(original.map((item) => item.meta.id)).toEqual(["02-b", "01-a"]);
  });

  it("compareCourseSummaries 稳定排序", () => {
    const ordered = [
      { id: "b", title: "Beta", questionCount: 1, chapterCount: 1, chapters: [] },
      { id: "a", title: "Alpha", questionCount: 1, chapterCount: 1, chapters: [] },
    ].sort(compareCourseSummaries);
    expect(ordered.map((item) => item.id)).toEqual(["a", "b"]);
  });
});
