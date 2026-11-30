import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ChapterNotFoundError, CourseNotFoundError } from "../../src/server/domain/errors";
import { FileCourseRepository } from "../../src/server/infrastructure/fileCourseRepository";
import {
  captureLogger,
  chapterFile,
  courseMeta,
  ensureDir,
  judgeQuestion,
  logLines,
  makeTempDir,
  multipleQuestion,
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

interface WriteCourseOptions {
  chapters?: Record<string, unknown>;
  meta?: Record<string, unknown>;
  omitMeta?: boolean;
  legacyQuestionsJson?: unknown;
  legacyQuestionsDir?: Record<string, unknown>;
}

async function writeCourse(
  courseId: string,
  options: WriteCourseOptions = {},
): Promise<string> {
  const courseDir = join(coursesDir, courseId);
  await ensureDir(courseDir);
  if (options.omitMeta !== true) {
    await writeJsonFile(join(courseDir, "course.json"), options.meta ?? courseMeta(courseId));
  }
  if (options.chapters !== undefined) {
    for (const [fileName, content] of Object.entries(options.chapters)) {
      await writeJsonFile(join(courseDir, "chapters", fileName), content);
    }
  }
  if (options.legacyQuestionsJson !== undefined) {
    await writeJsonFile(join(courseDir, "questions.json"), options.legacyQuestionsJson);
  }
  if (options.legacyQuestionsDir !== undefined) {
    for (const [fileName, content] of Object.entries(options.legacyQuestionsDir)) {
      await writeJsonFile(join(courseDir, "questions", fileName), content);
    }
  }
  return courseDir;
}

function createRepository(logs: CapturedLogs = captureLogger()): {
  repository: FileCourseRepository;
  logs: CapturedLogs;
} {
  const repository = new FileCourseRepository({ coursesDir, logger: logs.logger });
  return { repository, logs };
}

async function writeValidCourse(
  courseId: string,
  chapters: Record<string, unknown> = {
    "01-basics.json": chapterFile("01-basics", [
      singleQuestion(`${courseId}-q1`),
      judgeQuestion(`${courseId}-q2`),
    ]),
    "02-advanced.json": chapterFile(
      "02-advanced",
      [multipleQuestion(`${courseId}-q3`)],
      { order: 2 },
    ),
  },
): Promise<string> {
  return writeCourse(courseId, { chapters });
}

describe("FileCourseRepository.listCourses — 章节模型", () => {
  it("读取含多章节的合法课程", async () => {
    await writeValidCourse("alpha", {
      "01-basics.json": chapterFile("01-basics", [
        singleQuestion("a1"),
        judgeQuestion("a2"),
      ]),
      "02-advanced.json": chapterFile("02-advanced", [multipleQuestion("a3")], { order: 2 }),
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.warnings).toEqual([]);
    expect(result.courses).toHaveLength(1);
    const course = result.courses[0];
    expect(course?.meta.id).toBe("alpha");
    expect(course?.chapters.map((chapter) => chapter.meta.id)).toEqual([
      "01-basics",
      "02-advanced",
    ]);
    expect(course?.chapters[0]?.questions).toHaveLength(2);
  });

  it("章节按文件名字典序读取（排序由应用层按 order 负责）", async () => {
    await writeValidCourse("alpha", {
      "02-advanced.json": chapterFile("02-advanced", [singleQuestion("q2")], { order: 1 }),
      "01-basics.json": chapterFile("01-basics", [singleQuestion("q1")], { order: 2 }),
    });
    const { repository } = createRepository();

    const course = await repository.getCourse("alpha");

    expect(course.chapters.map((chapter) => chapter.meta.id)).toEqual(["01-basics", "02-advanced"]);
  });

  it("忽略以 . 或 _ 开头的课程目录和非目录文件", async () => {
    await writeValidCourse("alpha");
    await writeCourse(".template", {
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("x")]) },
    });
    await writeCourse("_draft", {
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("x")]) },
    });
    await writeTextFile(join(coursesDir, "README.md"), "题库说明");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses.map((course) => course.meta.id)).toEqual(["alpha"]);
    expect(result.warnings).toEqual([]);
  });

  it("单章坏数据 → 只产生带 chapterId 的 warning，其余章节仍可用", async () => {
    await writeValidCourse("alpha", {
      "01-basics.json": chapterFile("01-basics", [singleQuestion("a1")]),
      "02-bad.json": chapterFile("02-bad", [
        singleQuestion("bad-q1", { options: singleQuestion("x").options.slice(0, 3) }),
      ]),
    });
    const logs = captureLogger();
    const { repository } = createRepository(logs);

    const result = await repository.listCourses();

    expect(result.courses).toHaveLength(1);
    expect(result.courses[0]?.chapters.map((chapter) => chapter.meta.id)).toEqual(["01-basics"]);
    expect(result.warnings).toHaveLength(1);
    const warning = result.warnings[0];
    expect(warning?.courseId).toBe("alpha");
    expect(warning?.chapterId).toBe("02-bad");
    expect(warning?.message).toContain("chapters/02-bad.json");
    expect(warning?.message).toContain("第 1 题");
    expect(warning?.message).toContain("id: bad-q1");
    expect(warning?.message).toContain("单选题必须恰好 4 个选项");
    expect(logLines(logs, "WARN", "02-bad").length).toBeGreaterThan(0);
  });

  it("全部章节坏 → 课程不展示，warnings 为带 chapterId 的章节警告", async () => {
    const courseDir = await writeCourse("alpha", {
      chapters: { "01-bad.json": chapterFile("01-bad", []) },
    });
    await writeTextFile(join(courseDir, "chapters", "02-bad.json"), "{ not json");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.map((warning) => warning.chapterId).sort()).toEqual([
      "01-bad",
      "02-bad",
    ]);
    expect(result.warnings.some((warning) => warning.message.includes("至少需要 1 道题目"))).toBe(true);
    expect(result.warnings.some((warning) => warning.message.includes("JSON 解析失败"))).toBe(true);
  });

  it("chapters/ 目录缺失 → warning 且课程不展示", async () => {
    await writeCourse("alpha", {});
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.courseId).toBe("alpha");
    expect(result.warnings[0]?.chapterId).toBeUndefined();
    expect(result.warnings[0]?.message).toContain("没有有效章节");
    expect(result.warnings[0]?.message).toContain("chapters/ 目录不存在");
    expect(result.warnings[0]?.message).toContain("npm run new:chapter");
  });

  it("chapters/ 目录为空或只有非 .json 文件 → warning 含 new:chapter / 文档提示", async () => {
    await writeCourse("alpha", {});
    await writeTextFile(join(coursesDir, "alpha", "chapters", "notes.txt"), "not a chapter");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    const warning = result.warnings[0];
    expect(warning?.courseId).toBe("alpha");
    expect(warning?.chapterId).toBeUndefined();
    expect(warning?.message).toContain("没有 .json 章节文件");
    expect(warning?.message).toContain("npm run new:chapter -- alpha");
    expect(warning?.message).toContain('"<章节标题>"');
    expect(warning?.message).toContain("docs/question-format.md");
    expect(warning?.message).toContain("chapters/<chapter-id>.json");
  });

  it("course.json 无效 → warning 且课程不展示", async () => {
    await writeCourse("alpha", {
      meta: { id: "wrong-id", title: "坏元数据" },
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("q1")]) },
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.message).toContain("课程元数据无效");
    expect(result.warnings[0]?.message).toContain("必须与目录名");
  });

  it("检测到旧版 questions.json → 迁移提示 warning，同时保留有效章节", async () => {
    await writeCourse("alpha", {
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("q1")]) },
      legacyQuestionsJson: [singleQuestion("legacy")],
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toHaveLength(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.courseId).toBe("alpha");
    expect(result.warnings[0]?.message).toContain("旧版题目格式");
    expect(result.warnings[0]?.message).toContain("questions.json");
    expect(result.warnings[0]?.message).toContain("迁移到 chapters/");
  });

  it("检测到旧版 questions/ 目录 → 迁移提示 warning", async () => {
    await writeCourse("alpha", {
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("q1")]) },
      legacyQuestionsDir: { "01.json": [singleQuestion("legacy")] },
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toHaveLength(1);
    expect(result.warnings[0]?.message).toContain("questions/");
  });

  it("章节 id 与文件名不一致 → 该章无效，warning.chapterId 为文件名", async () => {
    await writeCourse("alpha", {
      chapters: {
        "01-x.json": chapterFile("01-x", [singleQuestion("q1")]),
        "02-y.json": chapterFile("02-other", [singleQuestion("q2")]),
      },
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses[0]?.chapters.map((chapter) => chapter.meta.id)).toEqual(["01-x"]);
    expect(result.warnings[0]?.chapterId).toBe("02-y");
    expect(result.warnings[0]?.message).toContain("必须与文件名「02-y.json」一致");
  });

  it("章节文件名不合法 → warning 指出文件名规则", async () => {
    await writeCourse("alpha", {
      chapters: { "Bad_Chapter.json": chapterFile("Bad_Chapter", [singleQuestion("q1")]) },
    });
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.chapterId).toBe("Bad_Chapter");
    expect(result.warnings[0]?.message).toContain("章节文件名不合法");
  });

  it("章节 questions 为空 + 章节 JSON 语法错误 → 精确 warning", async () => {
    const courseDir = await writeCourse("alpha", {
      chapters: { "01-empty.json": chapterFile("01-empty", []) },
    });
    await writeTextFile(join(courseDir, "chapters", "02-syntax.json"), "{ broken");
    const { repository } = createRepository();

    const result = await repository.listCourses();

    const emptyWarning = result.warnings.find((warning) => warning.chapterId === "01-empty");
    const syntaxWarning = result.warnings.find((warning) => warning.chapterId === "02-syntax");
    expect(emptyWarning?.message).toContain("章节至少需要 1 道题目");
    expect(syntaxWarning?.message).toContain("chapters/02-syntax.json");
    expect(syntaxWarning?.message).toContain("JSON 解析失败");
  });

  it("每次扫描重新读取：新增/修复章节立即生效", async () => {
    await writeValidCourse("alpha", {
      "01-basics.json": chapterFile("01-basics", [singleQuestion("q1")]),
    });
    const { repository } = createRepository();
    expect((await repository.listCourses()).courses[0]?.chapters).toHaveLength(1);

    await writeJsonFile(
      join(coursesDir, "alpha", "chapters", "02-more.json"),
      chapterFile("02-more", [singleQuestion("q2")]),
    );
    expect((await repository.listCourses()).courses[0]?.chapters).toHaveLength(2);

    // 弄坏一章 → warning 出现；修复后 → warning 消失。
    await writeJsonFile(join(coursesDir, "alpha", "chapters", "02-more.json"), chapterFile("02-more", []));
    expect((await repository.listCourses()).warnings).toHaveLength(1);
    await writeJsonFile(
      join(coursesDir, "alpha", "chapters", "02-more.json"),
      chapterFile("02-more", [singleQuestion("q2")]),
    );
    expect((await repository.listCourses()).warnings).toEqual([]);
  });

  it("题库目录不存在 → 返回空列表且不抛错", async () => {
    const logs = captureLogger();
    const repository = new FileCourseRepository({
      coursesDir: join(temp.path, "does-not-exist"),
      logger: logs.logger,
    });

    const result = await repository.listCourses();

    expect(result).toEqual({ courses: [], warnings: [] });
    expect(logLines(logs, "WARN", "题库目录不存在").length).toBeGreaterThan(0);
  });

  it("课程目录名不合法 → warning", async () => {
    await ensureDir(join(coursesDir, "Bad_Course"));
    const { repository } = createRepository();

    const result = await repository.listCourses();

    expect(result.courses).toEqual([]);
    expect(result.warnings[0]?.courseId).toBe("Bad_Course");
    expect(result.warnings[0]?.message).toContain("课程目录名不合法");
  });

  it("scan() 诊断信息带章节文件/题号/题目 id（供 validate:data 使用）", async () => {
    await writeCourse("alpha", {
      chapters: {
        "01-basics.json": chapterFile("01-basics", [singleQuestion("ok-q1")]),
        "02-bad.json": chapterFile("02-bad", [singleQuestion("bad-q1", { stem: "" })]),
      },
    });
    const { repository } = createRepository();

    const scan = await repository.scan();

    expect(scan.courses).toHaveLength(1);
    expect(scan.courseScans).toHaveLength(1);
    const chapterScans = scan.courseScans[0]?.chapters ?? [];
    const okScan = chapterScans.find((chapter) => chapter.chapterId === "01-basics");
    const badScan = chapterScans.find((chapter) => chapter.chapterId === "02-bad");
    expect(okScan?.ok).toBe(true);
    expect(okScan?.fileLabel).toBe("chapters/01-basics.json");
    expect(badScan?.ok).toBe(false);
    expect(badScan?.issues[0]?.questionIndex).toBe(1);
    expect(badScan?.issues[0]?.questionId).toBe("bad-q1");
    expect(scan.courseScans[0]?.valid).toBe(true);
  });
});

describe("FileCourseRepository.getCourse", () => {
  it("返回元数据与全部有效章节（坏章被剔除）", async () => {
    await writeValidCourse("alpha", {
      "01-basics.json": chapterFile("01-basics", [singleQuestion("a1"), judgeQuestion("a2")]),
      "02-bad.json": chapterFile("02-bad", []),
    });
    const { repository } = createRepository();

    const course = await repository.getCourse("alpha");

    expect(course.meta.id).toBe("alpha");
    expect(course.chapters).toHaveLength(1);
    expect(course.chapters[0]?.questions[1]?.type).toBe("judge");
  });

  it("课程不存在 / 无有效章节 / 元数据无效 → CourseNotFoundError", async () => {
    await writeCourse("empty", {});
    await writeCourse("meta-bad", { meta: { id: "wrong", title: "x" } });
    const { repository } = createRepository();

    await expect(repository.getCourse("missing")).rejects.toBeInstanceOf(CourseNotFoundError);
    await expect(repository.getCourse("empty")).rejects.toThrow(/没有有效章节|chapters/);
    await expect(repository.getCourse("meta-bad")).rejects.toThrow(/课程元数据无效/);
  });

  it("旧格式且无章节 → 404 信息中包含迁移提示", async () => {
    await writeCourse("legacy-only", { legacyQuestionsJson: [singleQuestion("q1")] });
    const { repository } = createRepository();

    await expect(repository.getCourse("legacy-only")).rejects.toThrow(/旧版题目格式/);
  });

  it.each(["../secret", "..", ".", "a/b", "ABC", "bad id", ""])(
    "拒绝目录穿越/非法课程 id：%j",
    async (courseId) => {
      const { repository } = createRepository();
      await expect(repository.getCourse(courseId)).rejects.toBeInstanceOf(CourseNotFoundError);
    },
  );
});

describe("FileCourseRepository.getChapter", () => {
  it("返回章节及其课程元数据", async () => {
    await writeValidCourse("alpha", {
      "01-basics.json": chapterFile("01-basics", [singleQuestion("q1"), singleQuestion("q2")], {
        title: "第 1 章 基础",
        order: 1,
      }),
    });
    const { repository } = createRepository();

    const result = await repository.getChapter("alpha", "01-basics");

    expect(result.course.id).toBe("alpha");
    expect(result.chapter.meta.id).toBe("01-basics");
    expect(result.chapter.meta.title).toBe("第 1 章 基础");
    expect(result.chapter.questions.map((question) => question.id)).toEqual(["q1", "q2"]);
  });

  it("章节不存在 → ChapterNotFoundError（信息含章节 id）", async () => {
    await writeValidCourse("alpha");
    const { repository } = createRepository();

    await expect(repository.getChapter("alpha", "missing")).rejects.toBeInstanceOf(
      ChapterNotFoundError,
    );
    await expect(repository.getChapter("alpha", "missing")).rejects.toThrow(
      /未找到章节「missing」/,
    );
  });

  it("章节数据无效 → ChapterNotFoundError（信息含章节/文件/题目）", async () => {
    await writeCourse("alpha", {
      chapters: {
        "01-basics.json": chapterFile("01-basics", [
          singleQuestion("bad-q1", { options: singleQuestion("x").options.slice(0, 2) }),
        ]),
      },
    });
    const { repository } = createRepository();

    await expect(repository.getChapter("alpha", "01-basics")).rejects.toThrow(
      /章节「01-basics」.*chapters\/01-basics\.json.*bad-q1/s,
    );
  });

  it("课程不存在 / 课程元数据无效 → CourseNotFoundError", async () => {
    await writeCourse("meta-bad", { meta: { id: "wrong", title: "x" } });
    const { repository } = createRepository();

    await expect(repository.getChapter("missing", "01-x")).rejects.toBeInstanceOf(
      CourseNotFoundError,
    );
    await expect(repository.getChapter("meta-bad", "01-x")).rejects.toBeInstanceOf(
      CourseNotFoundError,
    );
  });

  it.each(["../secret", "..", "ABC", "bad id", ""])(
    "拒绝非法章节 id：%j",
    async (chapterId) => {
      await writeValidCourse("alpha");
      const { repository } = createRepository();
      await expect(repository.getChapter("alpha", chapterId)).rejects.toBeInstanceOf(
        ChapterNotFoundError,
      );
    },
  );

  it("章节文件创建后立即可读（每次请求重扫）", async () => {
    await writeValidCourse("alpha");
    const { repository } = createRepository();
    await expect(repository.getChapter("alpha", "02-more")).rejects.toBeInstanceOf(
      ChapterNotFoundError,
    );

    await writeJsonFile(
      join(coursesDir, "alpha", "chapters", "02-more.json"),
      chapterFile("02-more", [singleQuestion("q9")]),
    );
    const chapter = await repository.getChapter("alpha", "02-more");
    expect(chapter.chapter.questions[0]?.id).toBe("q9");
  });
});
