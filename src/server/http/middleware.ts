import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from "express";
import type { ApiErrorBody } from "@shared/contract";
import { ChapterNotFoundError, CourseNotFoundError } from "../domain/errors";
import type { Logger } from "../infrastructure/logger";

/** Build the contract-shaped error body used by every API error response. */
export function apiErrorBody(code: string, message: string): ApiErrorBody {
  return { error: { code, message } };
}

/** Wrap async route handlers so rejected promises reach the error middleware. */
export function asyncHandler(
  handler: (request: Request, response: Response) => Promise<void>,
): RequestHandler {
  return (request, response, next: NextFunction) => {
    handler(request, response).catch(next);
  };
}

/**
 * Convert domain/unknown errors into the uniform `{ error: { code, message } }`
 * JSON body. Unexpected errors are logged with their stack and become a 500.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, request: Request, response: Response, next: NextFunction) => {
    if (response.headersSent) {
      next(error);
      return;
    }
    if (error instanceof CourseNotFoundError || error instanceof ChapterNotFoundError) {
      response.status(404).json(apiErrorBody(error.code, error.message));
      return;
    }
    if (error instanceof URIError) {
      response.status(400).json(apiErrorBody("BAD_REQUEST", "请求 URL 编码有误"));
      return;
    }
    logger.error(`请求处理失败：${request.method} ${request.originalUrl}`, error);
    response.status(500).json(apiErrorBody("INTERNAL_ERROR", "服务器内部错误，请查看服务端日志。"));
  };
}
