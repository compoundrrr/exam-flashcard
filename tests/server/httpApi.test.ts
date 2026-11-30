import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ApiErrorBody, CourseQuestionsResponse, CoursesResponse } from "@shared/contract";
import { CourseService, type CourseServicePort } from "../../src/server/application/courseService";
import { FileCourseRepository } from "../../src/server/infrastructure/fileCourseRepository";
import { createSilentLogger } from "../../src/server/infrastructure/logger";
import { createApp, type HealthResponse } from "../../src/server/http/app";
import {
  captureLogger,
  courseMeta,
  getJson,
  judgeQuestion,
  logLines,
  makeTempDir,
  singleQuestion,
  startTestServer,
  writeJsonFile,
  writeTextFile,
  type TempDirectory,
  type TestServer,
} from "./helpers";

const INDEX_HTML = '<!doctype html><html><body><div id="root">frontend-app</div></body></html>';

async function writeCourseFixture(
  coursesDir: string,
  courseId: string,
  options: {
    title?: string;
    examDate?: string;
    order?: number;
    questions: unknown[];
    questionsInMultipleFiles?: boolean;
  },
): Promise<void> {
  const courseDir = join(coursesDir, courseId);
  await writeJsonFile(join(courseDir, "course.json"), {
    ...courseMeta(courseId, options.title === undefined ? {} : { title: options.title }),
    ...(options.examDate === undefined ? {} : { examDate: options.examDate }),
    ...(options.order === undefined ? {} : { order: options.order }),
  });
  if (options.questionsInMultipleFiles === true) {
    await writeJsonFile(join(courseDir, "questions", "01-part.json"), options.questions.slice(0, 1));
    await writeJsonFile(join(courseDir, "questions", "02-part.json"), options.questions.slice(1));
    return;
  }
  await writeJsonFile(join(courseDir, "questions.json"), options.questions);
}

describe("HTTP API（真实文件仓储 + 临时题库）", () => {
  let temp!: TempDirectory;
  let coursesDir!: string;
  let server!: TestServer;

  beforeAll(async () => {
    temp = await makeTempDir();
    coursesDir = join(temp.path, "data", "courses");
    await writeCourseFixture(coursesDir, "biology", {
      title: "生物学",
      examDate: "2026-01-10",
      order: 1,
      questions: [singleQuestion("bio-q1"), judgeQuestion("bio-q2")],
    });
    await writeCourseFixture(coursesDir, "broken", {
      title: "坏数据课程",
      questions: [singleQuestion("bad-q1", { options: singleQuestion("x").options.slice(0, 2) })],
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

  it("GET /api/health 返回课程数与警告数，JSON + no-store", async () => {
    const response = await getJson<HealthResponse>(`${server.baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body).toEqual({ status: "ok", courseCount: 1, warningCount: 1 });
  });

  it("GET /api/courses 返回课程摘要与 warnings", async () => {
    const response = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);

    expect(response.status).toBe(200);
    expect(response.body.courses).toHaveLength(1);
    expect(response.body.courses[0]).toMatchObject({
      id: "biology",
      title: "生物学",
      examDate: "2026-01-10",
      order: 1,
      questionCount: 2,
    });
    expect(response.body.warnings).toHaveLength(1);
    expect(response.body.warnings[0]?.courseId).toBe("broken");
    expect(response.body.warnings[0]?.message).toContain("questions.json");
    expect(response.body.warnings[0]?.message).toContain("bad-q1");
  });

  it("GET /api/courses/:id/questions 返回契约结构", async () => {
    const response = await getJson<CourseQuestionsResponse>(
      `${server.baseUrl}/api/courses/biology/questions`,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.body.course.id).toBe("biology");
    expect(response.body.questions.map((question) => question.id)).toEqual(["bio-q1", "bio-q2"]);
    expect(response.body.questions[1]?.type).toBe("judge");
  });

  it("无效/不存在课程 → 404 + 统一错误结构", async () => {
    for (const courseId of ["broken", "missing"]) {
      const response = await getJson<ApiErrorBody>(
        `${server.baseUrl}/api/courses/${courseId}/questions`,
      );
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(response.body.error.code).toBe("NOT_FOUND");
      expect(response.body.error.message).toContain(courseId);
    }
  });

  it("拒绝路径穿越/非法课程 id（编码后的 ../）", async () => {
    const requests = [
      `${server.baseUrl}/api/courses/${encodeURIComponent("../secret")}/questions`,
      `${server.baseUrl}/api/courses/${encodeURIComponent("..")}/questions`,
      `${server.baseUrl}/api/courses/UPPERCASE/questions`,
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

  it("GET / 返回前端 index.html", async () => {
    const response = await fetch(`${server.baseUrl}/`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("frontend-app");
  });

  it("非 /api 的 HTML 路由 fallback 到 index.html（Express 5 兼容写法）", async () => {
    const response = await fetch(`${server.baseUrl}/courses/biology/flashcards`, {
      headers: { Accept: "text/html" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(await response.text()).toContain("frontend-app");
  });

  it("缺失静态资源不 fallback，返回 404", async () => {
    const response = await fetch(`${server.baseUrl}/assets/missing.js`);

    expect(response.status).toBe(404);
    expect(await response.text()).toContain("未找到资源");
  });

  it("非 GET 的未知路径 → JSON 404", async () => {
    const response = await fetch(`${server.baseUrl}/whatever`, { method: "POST" });

    expect(response.status).toBe(404);
    expect(((await response.json()) as ApiErrorBody).error.code).toBe("NOT_FOUND");
  });

  it("每次请求重新扫描：新增课程后刷新即可见", async () => {
    const before = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);
    await writeCourseFixture(coursesDir, "chemistry", {
      title: "化学",
      order: 2,
      questions: [singleQuestion("chem-q1")],
    });

    const after = await getJson<CoursesResponse>(`${server.baseUrl}/api/courses`);

    expect(after.body.courses.length).toBe(before.body.courses.length + 1);
    expect(after.body.courses.map((course) => course.id)).toContain("chemistry");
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
