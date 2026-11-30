import express from "express";
import type { Express, Request, Response, Router } from "express";
import type { CourseServicePort } from "../application/courseService";
import { ChapterNotFoundError, CourseNotFoundError } from "../domain/errors";
import type { Logger } from "../infrastructure/logger";
import { apiErrorBody, asyncHandler, createErrorHandler } from "./middleware";
import { createNotFoundHandler, mountStaticAssets } from "./staticAssets";

/** `GET /api/health` payload. */
export interface HealthResponse {
  status: "ok";
  courseCount: number;
  warningCount: number;
}

export interface AppOptions {
  courseService: CourseServicePort;
  /** Absolute path of the built web client; a guidance page is served when it is missing. */
  webDistDir: string;
  logger: Logger;
}

/**
 * Build the Express application (HTTP layer only; no listening side effects).
 * Every request re-reads the data directory through the repository, so adding
 * or fixing courses/chapters is visible on the next refresh.
 */
export function createApp(options: AppOptions): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use("/api", createApiRouter(options));
  mountStaticAssets(app, { webDistDir: options.webDistDir, logger: options.logger });
  app.use(createNotFoundHandler());
  app.use(createErrorHandler(options.logger));

  return app;
}

function createApiRouter(options: AppOptions): Router {
  const router: Router = express.Router();

  router.use((_request: Request, response: Response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  router.get(
    "/health",
    asyncHandler(async (_request, response) => {
      const { courses, warnings } = await options.courseService.listCourses();
      const body: HealthResponse = {
        status: "ok",
        courseCount: courses.length,
        warningCount: warnings.length,
      };
      response.json(body);
    }),
  );

  router.get(
    "/courses",
    asyncHandler(async (_request, response) => {
      response.json(await options.courseService.listCourses());
    }),
  );

  router.get(
    "/courses/:courseId/chapters/:chapterId/questions",
    asyncHandler(async (request, response) => {
      const courseId = readRouteParam(request, "courseId");
      const chapterId = readRouteParam(request, "chapterId");
      if (courseId.length === 0) {
        throw new CourseNotFoundError("", "缺少课程 id");
      }
      if (chapterId.length === 0) {
        throw new ChapterNotFoundError(courseId, "", "缺少章节 id");
      }
      response.json(await options.courseService.getChapterQuestions(courseId, chapterId));
    }),
  );

  router.get(
    "/courses/:courseId/questions",
    asyncHandler(async (request, response) => {
      const courseId = readRouteParam(request, "courseId");
      if (courseId.length === 0) {
        throw new CourseNotFoundError("", "缺少课程 id");
      }
      response.json(await options.courseService.getCourseQuestions(courseId));
    }),
  );

  // Unknown /api/* routes always get the JSON error shape (never the SPA fallback).
  router.use((request: Request, response: Response) => {
    response
      .status(404)
      .json(apiErrorBody("NOT_FOUND", `未知的 API 接口：${request.method} ${request.originalUrl}`));
  });

  return router;
}

/** Express 5 route params can be `string | string[]`; normalize to a string. */
function readRouteParam(request: Request, name: string): string {
  const raw: unknown = request.params[name];
  return typeof raw === "string" ? raw : "";
}
