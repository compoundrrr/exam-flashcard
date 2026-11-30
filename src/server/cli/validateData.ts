import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ConfigError, loadConfig } from "../config";
import { formatDataIssue } from "../domain/dataIssue";
import { FileCourseRepository } from "../infrastructure/fileCourseRepository";
import { createSilentLogger } from "../infrastructure/logger";

/**
 * `npm run validate:data` — validate every course directory and report the
 * offending file paths / question ids. Intended for the content-authoring agent:
 * exit code 0 = all good (or no data yet), 1 = invalid data, 2 = bad CLI config.
 */

const CLI_HELP = `题库数据校验

用法：
  npm run validate:data
  npm run validate:data -- --data-dir <目录>
  npx tsx src/server/cli/validateData.ts [--data-dir <目录>]

行为：
  - 逐个检查 <data-dir>/courses/<course-id>/ 下的 course.json 与题目文件；
  - 输出每门课程的状态、文件路径与题目 id；
  - 存在无效课程时以退出码 1 结束，全部有效（或还没有任何课程）时为 0。`;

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
    write("可以创建 data/courses/<course-id>/course.json 与题目文件后再运行校验。");
    return 0;
  }

  const repository = new FileCourseRepository({ coursesDir, logger: createSilentLogger() });
  const scan = await repository.scan();

  if (scan.courses.length === 0 && scan.failures.length === 0) {
    write("题库为空：没有找到任何课程目录（已忽略以 . 或 _ 开头的目录）。");
    return 0;
  }

  for (const course of scan.courses) {
    write(`✓ ${course.meta.id} — ${course.meta.title}（${course.questions.length} 道题）`);
  }
  for (const failure of scan.failures) {
    writeError(`✗ 课程「${failure.courseId}」数据无效：`);
    for (const issue of failure.issues) {
      writeError(`    - ${formatDataIssue(issue)}`);
    }
  }

  const questionCount = scan.courses.reduce((total, course) => total + course.questions.length, 0);
  if (scan.failures.length === 0) {
    write(`汇总：${scan.courses.length} 门课程、${questionCount} 道题目全部有效。`);
    return 0;
  }

  write(
    `汇总：${scan.courses.length} 门课程有效（${questionCount} 道题目），${scan.failures.length} 门课程数据无效。`,
  );
  writeError(`发现 ${scan.failures.length} 门课程的数据问题，请按文件路径与题目 id 修复后重试。`);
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
