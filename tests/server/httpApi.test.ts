import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type {
  ApiErrorBody,
  ChapterQuestionsResponse,
  CourseQuestionsResponse,
  CoursesResponse,
} from "@shared/contract";
import { CourseService, type CourseServicePort } from "../../src/server/application/courseService";
import { FileCourseRepository } from "../../src/server/infrastructure/fileCourseRepository";
import { createSilentLogger } from "../../src/server/infrastructure/logger";
import { createApp, type HealthResponse } from "../../src/server/http/app";
import {
  captureLogger,
  chapterFile,
  courseMeta,
  getJson,
  judgeQuestion,
  logLines,
  makeTempDir,
  multipleQuestion,
  singleQuestion,
  startTestServer,
  writeJsonFile,
  writeTextFile,
  type TempDirectory,
  type TestServer,
} from "./helpers";

const INDEX_HTML = '<!doctype html><html><body><div id="root">frontend-app</div></body></html>';

async function writeCourse(
  coursesDir: string,
  courseId: string,
  options: { meta?: unknown; chapters?: Record<string, unknown>; legacyQuestionsJson?: unknown },
): Promise<void> {
  const courseDir = join(coursesDir, courseId);
  await writeJsonFile(join(courseDir, "course.json"), options.meta ?? courseMeta(courseId));
  for (const [fileName, content] of Object.entries(options.chapters ?? {})) {
    await writeJsonFile(join(courseDir, "chapters", fileName), content);
  }
  if (options.legacyQuestionsJson !== undefined) {
    await writeJsonFile(join(courseDir, "questions.json"), options.legacyQuestionsJson);
  }
}

describe("HTTP API（章节模型 + 真实文件仓储 + 临时题库）", () => {
  let temp!: TempDirectory;
  let coursesDir!: string;
  let server!: TestServer;

  beforeAll(async () => {
    temp = await makeTempDir();
    coursesDir = join(temp.path, "data", "courses");
    await writeCourse(coursesDir, "biology", {
      meta: courseMeta("biology", { title: "生物学", order: 1 }),
      chapters: {
        "01-cells.json": chapterFile("01-cells", [singleQuestion("bio-q1"), judgeQuestion("bio-q2")], {
          title: "第 1 章 细胞",
          order: 1,
        }),
        "02-genetics.json": chapterFile("02-genetics", [multipleQuestion("bio-q3")], {
          title: "第 2 章 遗传",
          order: 2,
        }),
        "03-bad.json": chapterFile("03-bad", []),
      },
    });
    // 旧格式且没有 chapters/ → 课程不展示，但仍在 warnings 中提示迁移。
    await writeCourse(coursesDir, "chemistry", {
      meta: courseMeta("chemistry", { title: "化学" }),
      legacyQuestionsJson: [singleQuestion("chem-legacy")],
    });

    const webDistDir = join(temp.path, "dist", "web");
    await writeTextFile(join(webDistDir, "index.html"), INDEX_HTML);

    const app = createApp({
      courseService: new CourseService(
        new FileCourseRepository({ coursesDir, logger: createSilentLogger() }),
      ),
      webDistDir,
      logger: createSilentLogger(),
    });
    server = await startTestServer(app);
  });

  afterAll(async () => {
    await server.close();
    await temp.cleanup();
  });

  it("GET /api/health 包含课程数与警告数（章节级警告也计入）", async () => {
    const response = await getJson<HealthResponse>(`${server.baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual({ status: "ok", courseCount: 1, warningCount: 3 });
  });

  it("GET /api/courses 返回章节摘要（已排序）与带 chapterId 的 warnings", async () => {
    const response = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);

    expect(response.status).toBe(200);
    expect(response.body.courses).toHaveLength(1);
    const biology = response.body.courses[0];
    expect(biology).toMatchObject({
      id: "biology",
      title: "生物学",
      order: 1,
      questionCount: 3,
      chapterCount: 2,
    });
    expect(biology?.chapters).toEqual([
      { id: "01-cells", title: "第 1 章 细胞", order: 1, questionCount: 2 },
      { id: "02-genetics", title: "第 2 章 遗传", order: 2, questionCount: 1 },
    ]);

    const badChapterWarning = response.body.warnings.find(
      (warning) => warning.chapterId === "03-bad",
    );
    expect(badChapterWarning?.courseId).toBe("biology");
    expect(badChapterWarning?.message).toContain("chapters/03-bad.json");
    expect(badChapterWarning?.message).toContain("至少需要 1 道题目");

    const legacyWarning = response.body.warnings.find(
      (warning) => warning.courseId === "chemistry" && warning.chapterId === undefined,
    );
    expect(legacyWarning?.message).toContain("旧版题目格式");
  });

  it("GET /api/courses/:id/questions 按章节顺序聚合，并附加 chapterId / chapterTitle", async () => {
    const response = await getJson<CourseQuestionsResponse>(
      `${server.baseUrl}/api/courses/biology/questions`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body.course.id).toBe("biology");
    expect(response.body.questions.map((question) => question.id)).toEqual([
      "bio-q1",
      "bio-q2",
      "bio-q3",
    ]);
    expect(
      response.body.questions.map(({ id, chapterId, chapterTitle }) => ({
        id,
        chapterId,
        chapterTitle,
      })),
    ).toEqual([
      { id: "bio-q1", chapterId: "01-cells", chapterTitle: "第 1 章 细胞" },
      { id: "bio-q2", chapterId: "01-cells", chapterTitle: "第 1 章 细胞" },
      { id: "bio-q3", chapterId: "02-genetics", chapterTitle: "第 2 章 遗传" },
    ]);
  });

  it("GET /api/courses/:id/chapters/:chapterId/questions 返回单章题目与章节摘要", async () => {
    const response = await getJson<ChapterQuestionsResponse>(
      `${server.baseUrl}/api/courses/biology/chapters/01-cells/questions`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body.course.id).toBe("biology");
    expect(response.body.chapter).toEqual({
      id: "01-cells",
      title: "第 1 章 细胞",
      order: 1,
      questionCount: 2,
    });
    expect(response.body.questions.map((question) => question.id)).toEqual(["bio-q1", "bio-q2"]);
    // 单章接口保持契约中的 Question[]，不携带聚合接口专用的 chapterId/chapterTitle。
    for (const question of response.body.questions) {
      expect(question).not.toHaveProperty("chapterId");
      expect(question).not.toHaveProperty("chapterTitle");
    }
  });

  it("章节不存在 / 章节数据无效 → 404 且错误信息说明章节 id", async () => {
    const missing = await getJson<ApiErrorBody>(
      `${server.baseUrl}/api/courses/biology/chapters/nope/questions`,
    );
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");
    expect(missing.body.error.message).toContain("nope");

    const invalid = await getJson<ApiErrorBody>(
      `${server.baseUrl}/api/courses/biology/chapters/03-bad/questions`,
    );
    expect(invalid.status).toBe(404);
    expect(invalid.body.error.code).toBe("NOT_FOUND");
    expect(invalid.body.error.message).toContain("03-bad");
    expect(invalid.body.error.message).toContain("至少需要 1 道题目");
  });

  it("课程不存在 / 旧格式课程无有效章节 → 404", async () => {
    const missingCourse = await getJson<ApiErrorBody>(
      `${server.baseUrl}/api/courses/missing/chapters/01-x/questions`,
    );
    expect(missingCourse.status).toBe(404);
    expect(missingCourse.body.error.message).toContain("missing");

    const aggregate = await getJson<ApiErrorBody>(`${server.baseUrl}/api/courses/chemistry/questions`);
    expect(aggregate.status).toBe(404);
    expect(aggregate.body.error.code).toBe("NOT_FOUND");

    const chapter = await getJson<ApiErrorBody>(
      `${server.baseUrl}/api/courses/chemistry/chapters/01-x/questions`,
    );
    expect(chapter.status).toBe(404);
  });

  it("拒绝路径穿越/非法 id（课程与章节）", async () => {
    const requests = [
      `${server.baseUrl}/api/courses/${encodeURIComponent("../secret")}/chapters/01-x/questions`,
      `${server.baseUrl}/api/courses/UPPERCASE/chapters/01-x/questions`,
      `${server.baseUrl}/api/courses/biology/chapters/${encodeURIComponent("../secret")}/questions`,
      `${server.baseUrl}/api/courses/biology/chapters/UPPERCASE/questions`,
    ];
    for (const url of requests) {
      const response = await getJson<ApiErrorBody>(url);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
  });

  it("未知 /api 路由 → JSON 404（即使 Accept: text/html）", async () => {
    const response = await getJson<ApiErrorBody>(`${server.baseUrl}/api/does-not-exist`, {
      headers: { Accept: "text/html" },
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("GET / 返回前端 index.html，未知客户端路由 fallback 到 index.html", async () => {
    const root = await fetch(`${server.baseUrl}/`);
    expect(root.status).toBe(200);
    expect(root.headers.get("content-type")).toContain("text/html");
    expect(await root.text()).toContain("frontend-app");

    const spa = await fetch(`${server.baseUrl}/courses/biology/chapters/01-cells`, {
      headers: { Accept: "text/html" },
    });
    expect(spa.status).toBe(200);
    expect(await spa.text()).toContain("frontend-app");
  });

  it("缺失静态资源不 fallback；非 GET 未知路径 → JSON 404", async () => {
    const asset = await fetch(`${server.baseUrl}/assets/missing.js`);
    expect(asset.status).toBe(404);

    const post = await fetch(`${server.baseUrl}/whatever`, { method: "POST" });
    expect(post.status).toBe(404);
    expect(((await post.json()) as ApiErrorBody).error.code).toBe("NOT_FOUND");
  });

  it("每次请求重新扫描：新增章节后刷新即可见", async () => {
    const before = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);
    expect(before.body.courses[0]?.chapterCount).toBe(2);

    await writeJsonFile(
      join(coursesDir, "biology", "chapters", "04-fresh.json"),
      chapterFile("04-fresh", [judgeQuestion("bio-q4")], { title: "第 4 章", order: 4 }),
    );

    const after = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);
    expect(after.body.courses[0]?.chapterCount).toBe(3);
    expect(after.body.courses[0]?.questionCount).toBe(4);

    const chapter = await getJson<ChapterQuestionsResponse>(
      `${server.baseUrl}/api/courses/biology/chapters/04-fresh/questions`,
    );
    expect(chapter.status).toBe(200);
    expect(chapter.body.questions[0]?.id).toBe("bio-q4");
  });
});

describe("HTTP 前端资源缺失时", () => {
  let temp!: TempDirectory;
  let server!: TestServer;

  beforeAll(async () => {
    temp = await makeTempDir();
    const app = createApp({
      courseService: new CourseService(
        new FileCourseRepository({
          coursesDir: join(temp.path, "data", "courses"),
          logger: createSilentLogger(),
        }),
      ),
      webDistDir: join(temp.path, "dist", "web"),
      logger: createSilentLogger(),
    });
    server = await startTestServer(app);
  });

  afterAll(async () => {
    await server.close();
    await temp.cleanup();
  });

  it("根路径返回清晰的构建提示页面而不是崩溃", async () => {
    const response = await fetch(`${server.baseUrl}/`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("前端资源尚未构建");
    expect(html).toContain("npm run build");
  });

  it("API 不受前端资源缺失影响", async () => {
    const response = await getJson<HealthResponse>(`${server.baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok", courseCount: 0, warningCount: 0 });
  });
});

describe("HTTP 错误处理", () => {
  it("服务层抛出未知异常 → 500 + JSON 错误结构，并记录日志", async () => {
    const logs = captureLogger();
    const failingService: CourseServicePort = {
      listCourses: async () => {
        throw new Error("boom");
      },
      getCourseQuestions: async () => {
        throw new Error("boom");
      },
      getChapterQuestions: async () => {
        throw new Error("boom");
      },
    };
    const app = createApp({
      courseService: failingService,
      webDistDir: "/nonexistent/web-dist-for-test",
      logger: logs.logger,
    });
    const server = await startTestServer(app);
    try {
      const response = await getJson<ApiErrorBody>(`${server.baseUrl}/api/courses`);
      expect(response.status).toBe(500);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(response.body.error.code).toBe("INTERNAL_ERROR");
      expect(logLines(logs, "ERROR", "请求处理失败").length).toBeGreaterThan(0);
      expect(logs.lines.some((line) => line.includes("boom"))).toBe(true);
    } finally {
      await server.close();
    }
  });
});
