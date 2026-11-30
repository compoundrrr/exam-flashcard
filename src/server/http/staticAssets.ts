import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import type { Express, NextFunction, Request, Response } from "express";
import type { Logger } from "../infrastructure/logger";
import { apiErrorBody } from "./middleware";

export interface StaticAssetsOptions {
  /** Absolute path of the built web client (`dist/web`). */
  webDistDir: string;
  logger: Logger;
}

/**
 * Serve the built React client (`dist/web`) and fall back to `index.html` for
 * client-side routes. Used instead of Express's legacy `"*"` route because
 * Express 5 / path-to-regexp v8 reject that pattern.
 */
export function mountStaticAssets(app: Express, options: StaticAssetsOptions): void {
  const indexPath = path.join(options.webDistDir, "index.html");
  const hasWebDist = existsSync(indexPath);

  if (hasWebDist) {
    app.use(express.static(options.webDistDir));
  } else {
    options.logger.warn(
      `前端构建产物不存在：${indexPath}。开发模式请用 npm run dev（Vite 在 5174 端口），或运行 npm run build 生成 dist/web。`,
    );
  }

  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      next();
      return;
    }
    const requestPath = request.path;
    // API routes are handled by the API router (including its JSON 404).
    if (requestPath === "/api" || requestPath.startsWith("/api/")) {
      next();
      return;
    }
    // Missing asset files should not silently return index.html.
    if (/\.[A-Za-z0-9]+$/.test(requestPath)) {
      response.status(404).type("text/plain").send(`未找到资源：${requestPath}`);
      return;
    }
    if (request.accepts("html") === false) {
      next();
      return;
    }
    if (hasWebDist) {
      response.sendFile(indexPath);
      return;
    }
    response.status(200).type("html").send(renderMissingWebDistPage(options.webDistDir));
  });
}

function renderMissingWebDistPage(webDistDir: string): string {
  const escapedPath = escapeHtml(webDistDir);
  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>前端资源尚未构建 · 期末复习闪卡</title>
    <style>
      :root { color-scheme: light; }
      body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f5f4f0; color: #26312c; font-family: -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; }
      main { max-width: 680px; padding: 40px; line-height: 1.75; }
      h1 { font-size: 1.5rem; margin: 0 0 16px; }
      code { background: #e8e5dd; border-radius: 4px; padding: 2px 6px; font-size: 0.9em; }
      a { color: #3f6f5f; }
    </style>
  </head>
  <body>
    <main>
      <h1>前端资源尚未构建</h1>
      <p>未找到 <code>${escapedPath}</code>。</p>
      <p>开发模式：运行 <code>npm run dev</code>，前端由 Vite 在 <code>5174</code> 端口提供。</p>
      <p>生产模式：运行 <code>npm run build</code> 生成 <code>dist/web</code> 后再启动服务。</p>
      <p>后端 API 已可用：<a href="/api/health">/api/health</a> · <a href="/api/courses">/api/courses</a></p>
    </main>
  </body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Final JSON 404 for unknown non-API requests (e.g. POST to an arbitrary path). */
export function createNotFoundHandler() {
  return (request: Request, response: Response): void => {
    response
      .status(404)
      .json(apiErrorBody("NOT_FOUND", `未找到：${request.method} ${request.originalUrl}`));
  };
}
