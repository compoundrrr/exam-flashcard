import path from "node:path";
import { ConfigError, HELP_TEXT, loadConfig, type ServerConfig } from "./config";
import { CourseService } from "./application/courseService";
import { FileCourseRepository } from "./infrastructure/fileCourseRepository";
import { openAppWindow } from "./infrastructure/appWindow";
import { createLogger } from "./infrastructure/logger";
import { createApp } from "./http/app";

/**
 * Composition root: load config, wire repository → service → HTTP app,
 * listen on 127.0.0.1 and open the app window (unless `--no-open`).
 */
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log(HELP_TEXT);
    return;
  }

  let config: ServerConfig;
  try {
    config = loadConfig({ argv });
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`配置错误：${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  const logger = createLogger();
  const coursesDir = path.join(config.dataDir, "courses");
  const repository = new FileCourseRepository({ coursesDir, logger });
  const courseService = new CourseService(repository);

  // Warm scan so startup logs already show the loaded data and data warnings.
  const { courses, warnings } = await repository.listCourses();
  const chapterCount = courses.reduce((total, course) => total + course.chapters.length, 0);
  const questionCount = courses.reduce(
    (total, course) =>
      total + course.chapters.reduce((sum, chapter) => sum + chapter.questions.length, 0),
    0,
  );
  logger.info(`题库目录：${coursesDir}`);
  logger.info(
    `已加载 ${courses.length} 门课程（${chapterCount} 个章节、${questionCount} 道题目），${warnings.length} 条数据警告`,
  );
  if (courses.length === 0) {
    logger.warn("当前没有可用课程；请检查题库数据，或运行 npm run validate:data 排查。");
  }

  const app = createApp({ courseService, webDistDir: config.webDistDir, logger });

  const server = app.listen(config.port, config.host);
  const url = `http://${config.host}:${config.port}`;

  server.on("listening", () => {
    logger.info(`服务已启动：${url}`);
    if (!config.openWindow) {
      logger.info("已禁用自动打开应用窗口（--no-open / NO_OPEN）。");
      return;
    }
    void openAppWindow(url, { logger }).then((opened) => {
      if (!opened) {
        logger.warn(`未能自动打开应用窗口，请手动访问 ${url}`);
      }
    });
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      logger.error(
        `端口 ${config.port} 已被占用。请关闭占用该端口的进程，或用 --port / PORT 指定其他端口。`,
      );
    } else {
      logger.error("服务监听失败", error);
    }
    process.exitCode = 1;
    if (server.listening) server.close();
  });

  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`收到 ${signal}，正在关闭服务…`);
    server.close(() => {
      logger.info("服务已关闭。");
      process.exit(0);
    });
    server.closeAllConnections();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error("服务启动失败：", error);
  process.exitCode = 1;
});
