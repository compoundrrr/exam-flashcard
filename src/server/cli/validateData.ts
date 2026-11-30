import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ConfigError, loadConfig } from "../config";
import { formatDataIssue } from "../domain/dataIssue";
import { FileCourseRepository } from "../infrastructure/fileCourseRepository";
import { createSilentLogger } from "../infrastructure/logger";

/**
 * `npm run validate:data` — validate every course directory / chapter file and
 * report the offending chapter file, chapter id, question index and question id.
 * Intended for the content-authoring agent:
 * exit code 0 = all good (or no data yet), 1 = invalid data, 2 = bad CLI config.
 */

const CLI_HELP = `题库数据校验（课程逐章题库）

用法：
  npm run validate:data
  npm run validate:data -- --data-dir <目录>
  npx tsx src/server/cli/validateData.ts [--data-dir <目录>]

数据格式：
  <data-dir>/courses/<course-id>/course.json          课程元数据
  <data-dir>/courses/<course-id>/chapters/<章节>.json 每章一个文件（章节 id 必须等于文件名）

行为：
  - 逐课程输出章节数与题量，逐章打印 ✓/✗；
  - 错误精确定位到章节文件、章节 id、题号与题目 id；
  - 旧版 questions.json / questions/ 会提示迁移到 chapters/；
  - 存在数据问题时退出码 1，全部有效（或还没有任何课程）时为 0，配置错误为 2。`;

export interface ValidateDataOptions {
  /** CLI arguments without the node/script prefix. */
  argv?: readonly string[];
  /** Sink for normal output (default `console.log`). */
  write?: (line: string) => void;
  /** Sink for problems (default `console.error`). */
  writeError?: (line: string) => void;
}

/** Run the validation and resolve with the process exit code. */
export async function runValidateData(options: ValidateDataOptions = {}): Promise<number> {
  const write = options.write ?? ((line: string) => console.log(line));
  const writeError = options.writeError ?? ((line: string) => console.error(line));
  const argv = options.argv ?? process.argv.slice(2);

  if (argv.includes("--help") || argv.includes("-h")) {
    write(CLI_HELP);
    return 0;
  }

  let config;
  try {
    config = loadConfig({ argv });
  } catch (error) {
    if (error instanceof ConfigError) {
      writeError(`配置错误：${error.message}`);
      return 2;
    }
    throw error;
  }

  const coursesDir = path.join(config.dataDir, "courses");
  write(`校验题库目录：${coursesDir}`);

  if (!existsSync(coursesDir)) {
    write("题库目录不存在，当前没有课程数据。");
    write("可以创建 data/courses/<course-id>/course.json 与 chapters/<chapter-id>.json 后再运行校验。");
    return 0;
  }

  const repository = new FileCourseRepository({ coursesDir, logger: createSilentLogger() });
  const scan = await repository.scan();

  if (scan.courseScans.length === 0) {
    write("题库为空：没有找到任何课程目录（已忽略以 . 或 _ 开头的目录）。");
    return 0;
  }

  let validCourses = 0;
  let validChapters = 0;
  let questionCount = 0;
  let problemCount = 0;

  for (const courseScan of scan.courseScans) {
    const courseId = courseScan.courseId;
    if (courseScan.meta === undefined) {
      problemCount += 1;
      writeError(`✗ 课程「${courseId}」元数据无效：`);
      for (const issue of courseScan.issues) {
        writeError(`    - ${formatDataIssue(issue)}`);
      }
      continue;
    }

    const courseChapters = courseScan.chapters.filter(
      (chapterScan) => chapterScan.chapter !== undefined,
    );
    const courseQuestionCount = courseChapters.reduce(
      (total, chapterScan) => total + (chapterScan.chapter?.questions.length ?? 0),
      0,
    );
    write(
      `课程：${courseId} — ${courseScan.meta.title}（${courseChapters.length} 个章节、${courseQuestionCount} 道题目）`,
    );

    if (courseScan.legacyDetected) {
      problemCount += 1;
      writeError(
        `  ✗ 检测到旧版题目格式（questions.json / questions/），已不再支持；请迁移到 chapters/<chapter-id>.json（npm run new:chapter -- ${courseId} "<章节名>"）`,
      );
    }

    for (const chapterScan of courseScan.chapters) {
      if (chapterScan.chapter !== undefined) {
        validChapters += 1;
        questionCount += chapterScan.chapter.questions.length;
        write(
          `  ✓ ${chapterScan.fileLabel}（id: ${chapterScan.chapterId}）— ${chapterScan.chapter.meta.title}（${chapterScan.chapter.questions.length} 题）`,
        );
        continue;
      }
      problemCount += 1;
      writeError(`  ✗ ${chapterScan.fileLabel}（章节 id: ${chapterScan.chapterId}）数据无效：`);
      for (const issue of chapterScan.issues) {
        writeError(`      - ${formatDataIssue(issue)}`);
      }
    }

    if (courseScan.valid) {
      validCourses += 1;
    } else if (courseScan.chapters.length === 0) {
      problemCount += 1;
      for (const issue of courseScan.issues) {
        writeError(
          `  ✗ 没有有效章节：${issue.message}（可用 npm run new:chapter -- ${courseId} "<章节名>" 新增章节）`,
        );
      }
    } else {
      writeError(
        `  ✗ 课程没有有效章节（${courseScan.chapters.length} 个章节文件均校验失败）`,
      );
    }
  }

  if (problemCount === 0) {
    write(
      `汇总：${validCourses} 门课程、${validChapters} 个章节、${questionCount} 道题目全部有效。`,
    );
    return 0;
  }

  write(
    `汇总：${validCourses} 门课程有效（${validChapters} 个章节、${questionCount} 道题目），${problemCount} 个数据问题。`,
  );
  writeError(`发现 ${problemCount} 个数据问题，请按章节文件、章节 id、题号与题目 id 修复后重试。`);
  return 1;
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return pathToFileURL(path.resolve(entry)).href === import.meta.url;
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  runValidateData().then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      console.error("校验失败：", error);
      process.exitCode = 1;
    },
  );
}
