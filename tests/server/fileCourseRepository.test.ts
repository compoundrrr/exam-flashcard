import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CourseNotFoundError } from "../../src/server/domain/errors";
import { FileCourseRepository } from "../../src/server/infrastructure/fileCourseRepository";
import {
  captureLogger,
  courseMeta,
  ensureDir,
  judgeQuestion,
  logLines,
  makeTempDir,
  singleQuestion,
  writeJsonFile,
  writeTextFile,
  type CapturedLogs,
  type TempDirectory,
} from "./helpers";

let temp: TempDirectory;
let coursesDir: string;

beforeEach(async () => {
  temp = await makeTempDir();
  coursesDir = join(temp.path, "data", "courses");
  await ensureDir(coursesDir);
});

afterEach(async () => {
  await temp.cleanup();
});

function createRepository(logs: CapturedLogs = captureLogger()): {
  repository: FileCourseRepository;
  logs: CapturedLogs;
} {
  const repository = new FileCourseRepository({ coursesDir, logger: logs.logger });
  return { repository, logs };
}

async function writeValidCourse(
  courseId: string,
  options: { title?: string; questionCount?: number; order?: number } = {},
): Promise<void> {
  const courseDir = join(coursesDir, courseId);
  await writeJsonFile(join(courseDir, "course.json"), {
    ...courseMeta(courseId, options.title === undefined ? {} : { title: options.title }),
    ...(options.order === undefined ? {} : { order: options.order }),
  });
  const questionCount = options.questionCount ?? 2;
  await writeJsonFile(
    join(courseDir, "questions.json"),
    Array.from({ length: questionCount }, (_, index) => singleQuestion(`${courseId}-q${index + 1}`)),
  );
}

describe("FileCourseRepository.listCourses", () => {
  it("读取合法课程并返回课程数据", async () => {
    await writeValidCourse("alpha", { title: "阿尔法" });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.warnings).toEqual([]);
    expect(result.courses).toHaveLength(1);
    expect(result.courses[0]?.meta.id).toBe("alpha");
    expect(result.courses[0]?.questions).toHaveLength(2);
  });

  it("忽略以 . 或 _ 开头的目录和非目录文件", async () => {
    await writeValidCourse("alpha");
    await writeValidCourse(".template", { questionCount: 0 });
    await writeValidCourse("_draft", { questionCount: 0 });
    await writeTextFile(join(coursesDir, "README.md"), "题库说明");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses.map((course) => course.meta.id)).toEqual(["alpha"]);
    expect(result.warnings).toEqual([]);
  });

  it("坏课程被剔除并作为 warning 返回（含文件路径与题目 id），同时记录日志", async () => {
    await writeValidCourse("good");
    const brokenDir = join(coursesDir, "broken");
    await writeJsonFile(join(brokenDir, "course.json"), courseMeta("broken"));
    await writeJsonFile(join(brokenDir, "questions.json"), [
      singleQuestion("broken-q1", { options: singleQuestion("x").options.slice(0, 3) }),
    ]);
    const logs = captureLogger();
    const { repository } = createRepository(logs);

    const result = await repository.listCourses();

    expect(result.courses.map((course) => course.meta.id)).toEqual(["good"]);
    expect(result.warnings).toHaveLength(1);
    const warning = result.warnings[0];
    expect(warning?.courseId).toBe("broken");
    expect(warning?.message).toContain("questions.json");
    expect(warning?.message).toContain("第 1 题");
    expect(warning?.message).toContain("id: broken-q1");
    expect(warning?.message).toContain("单选题必须恰好 4 个选项");
    expect(logLines(logs, "WARN", "broken").length).toBeGreaterThan(0);
  });

  it("课程目录名不合法 → warning 提示规则", async () => {
    await ensureDir(join(coursesDir, "Bad_Course"));
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.courseId).toBe("Bad_Course");
    expect(result.warnings[0]?.message).toContain("课程目录名不合法");
  });

  it("缺少 course.json → warning", async () => {
    await ensureDir(join(coursesDir, "no-meta"));
    await writeJsonFile(join(coursesDir, "no-meta", "questions.json"), [singleQuestion("q1")]);
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("course.json");
    expect(result.warnings[0]?.message).toContain("文件不存在");
  });

  it("同时存在 questions.json 与 questions/ → warning", async () => {
    const courseDir = join(coursesDir, "ambiguous");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("ambiguous"));
    await writeJsonFile(join(courseDir, "questions.json"), [singleQuestion("q1")]);
    await writeJsonFile(join(courseDir, "questions", "01.json"), [singleQuestion("q2")]);
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("只保留一种题目来源");
  });

  it("缺少题目来源 → warning", async () => {
    const courseDir = join(coursesDir, "empty-course");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("empty-course"));
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("缺少题目来源");
  });

  it("题目 JSON 语法错误 → warning 含文件路径", async () => {
    const courseDir = join(coursesDir, "bad-json");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("bad-json"));
    await writeTextFile(join(courseDir, "questions.json"), "{ not valid json");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("questions.json");
    expect(result.warnings[0]?.message).toContain("JSON 解析失败");
  });

  it("questions/ 目录为空或只有非 json 文件 → warning", async () => {
    const courseDir = join(coursesDir, "multi-empty");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("multi-empty"));
    await writeTextFile(join(courseDir, "questions", "notes.txt"), "not a question file");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("目录中没有 .json 题目文件");
  });

  it("题库目录不存在 → 返回空列表且不抛错", async () => {
    const missingDir = join(temp.path, "does-not-exist");
    const logs = captureLogger();
    const repository = new FileCourseRepository({ coursesDir: missingDir, logger: logs.logger });

    const result = await repository.listCourses();

    expect(result).toEqual({ courses: [], warnings: [] });
    expect(logLines(logs, "WARN", "题库目录不存在").length).toBeGreaterThan(0);
  });

  it("每次调用都重新扫描，新增题目/课程立即生效", async () => {
    await writeValidCourse("alpha");
    const { repository } = createRepository();
    expect((await repository.listCourses()).courses).toHaveLength(1);

    await writeValidCourse("beta");
    expect((await repository.listCourses()).courses).toHaveLength(2);

    // 修复一个坏课程后它也立即出现在列表中。
    const brokenDir = join(coursesDir, "broken");
    await writeJsonFile(join(brokenDir, "course.json"), courseMeta("broken"));
    await writeJsonFile(join(brokenDir, "questions.json"), [singleQuestion("bad", { answer: [] })]);
    expect((await repository.listCourses()).warnings).toHaveLength(1);
    await writeJsonFile(join(brokenDir, "questions.json"), [singleQuestion("fixed")]);
    const repaired = await repository.listCourses();
    expect(repaired.warnings).toEqual([]);
    expect(repaired.courses.map((course) => course.meta.id)).toContain("broken");
  });
});

describe("FileCourseRepository.getCourse", () => {
  it("返回元数据与题目，支持 questions/ 多文件按文件名排序合并", async () => {
    const courseDir = join(coursesDir, "multi");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("multi"));
    await writeJsonFile(join(courseDir, "questions", "02-second.json"), [
      singleQuestion("q3"),
      judgeQuestion("q4"),
    ]);
    await writeJsonFile(join(courseDir, "questions", "01-first.json"), [
      singleQuestion("q1"),
      singleQuestion("q2"),
    ]);
    const { repository } = createRepository();

    const course = await repository.getCourse("multi");

    expect(course.meta.id).toBe("multi");
    expect(course.questions.map((question) => question.id)).toEqual(["q1", "q2", "q3", "q4"]);
    expect(course.questions[3]?.type).toBe("judge");
  });

  it("课程不存在 → CourseNotFoundError", async () => {
    const { repository } = createRepository();

    await expect(repository.getCourse("missing")).rejects.toBeInstanceOf(CourseNotFoundError);
    await expect(repository.getCourse("missing")).rejects.toThrow("未找到课程「missing」");
  });

  it("课程数据无效 → CourseNotFoundError，消息含文件路径与题目 id", async () => {
    const courseDir = join(coursesDir, "invalid");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("invalid"));
    await writeJsonFile(join(courseDir, "questions.json"), [
      singleQuestion("invalid-q1", { options: singleQuestion("x").options.slice(0, 2) }),
    ]);
    const { repository } = createRepository();

    await expect(repository.getCourse("invalid")).rejects.toThrow(/questions\.json/);
    await expect(repository.getCourse("invalid")).rejects.toThrow(/invalid-q1/);
  });

  it.each(["../secret", "..", ".", "a/b", "ABC", "bad id", ""])(
    "拒绝目录穿越/非法 id：%j",
    async (courseId) => {
      // 在题库目录之外放一个诱饵文件，确保永远不会被读到。
      await writeJsonFile(join(temp.path, "data", "secret", "course.json"), courseMeta("secret"));
      const { repository } = createRepository();

      await expect(repository.getCourse(courseId)).rejects.toBeInstanceOf(CourseNotFoundError);
    },
  );

  it("记录无效课程请求的日志", async () => {
    const logs = captureLogger();
    const courseDir = join(coursesDir, "invalid");
    await writeJsonFile(join(courseDir, "course.json"), courseMeta("invalid"));
    await writeJsonFile(join(courseDir, "questions.json"), [singleQuestion("q1", { stem: "" })]);
    const { repository } = createRepository(logs);

    await expect(repository.getCourse("invalid")).rejects.toBeInstanceOf(CourseNotFoundError);
    expect(logLines(logs, "WARN", "invalid").length).toBeGreaterThan(0);
  });
});
