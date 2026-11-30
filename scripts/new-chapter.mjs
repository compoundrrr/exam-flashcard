#!/usr/bin/env node
/**
 * 给已有课程新增一章题目文件。
 *
 * 用法：
 *   npm run new:chapter -- <course-id> <chapter-id> "<章节标题>" [--order <数字>]
 *
 * 生成 data/courses/<course-id>/chapters/<chapter-id>.json，questions 初始为空；
 * 按 docs/question-format.md 填写题目后运行 npm run validate:data。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataRoot = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(root, "data");
const coursesDir = join(dataRoot, "courses");
const dataLabel = process.env.DATA_DIR ? join(dataRoot, "courses") : "data/courses";
const slugPattern = /^[a-z0-9][a-z0-9-]*$/;

function fail(message) {
  console.error(`\n[new:chapter] ${message}\n`);
  process.exit(1);
}

const argv = process.argv.slice(2);
const positional = [];
let orderOption;

for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--order") {
    orderOption = argv[i + 1];
    i += 1;
  } else if (arg.startsWith("--order=")) {
    orderOption = arg.slice("--order=".length);
  } else if (arg === "--help" || arg === "-h") {
    console.log('用法: npm run new:chapter -- <course-id> <chapter-id> "<章节标题>" [--order <数字>]');
    process.exit(0);
  } else {
    positional.push(arg);
  }
}

const [courseId, chapterId, title] = positional;
if (!courseId || !chapterId || !title) {
  fail('缺少参数。用法: npm run new:chapter -- <course-id> <chapter-id> "<章节标题>" [--order <数字>]');
}
if (!slugPattern.test(courseId)) {
  fail("课程 id 只能包含小写字母、数字和连字符，且不能以连字符开头。");
}
if (!slugPattern.test(chapterId)) {
  fail("章节 id 只能包含小写字母、数字和连字符，且不能以连字符开头（同时会作为文件名）。");
}
if (title.trim().length === 0) {
  fail("章节标题不能为空。");
}

const courseDir = join(coursesDir, courseId);
if (!existsSync(join(courseDir, "course.json"))) {
  fail(`课程不存在：${dataLabel}/${courseId}（先用 npm run new:course 创建课程）`);
}

const chaptersDir = join(courseDir, "chapters");
mkdirSync(chaptersDir, { recursive: true });
const chapterFile = join(chaptersDir, `${chapterId}.json`);
if (existsSync(chapterFile)) {
  fail(`章节文件已存在：${dataLabel}/${courseId}/chapters/${chapterId}.json`);
}

let order = orderOption === undefined ? undefined : Number.parseInt(orderOption, 10);
if (order !== undefined && !Number.isInteger(order)) {
  fail("--order 必须是整数。");
}
if (order === undefined) {
  const existingOrders = readdirSync(chaptersDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => {
      try {
        const chapter = JSON.parse(readFileSync(join(chaptersDir, entry.name), "utf8"));
        return typeof chapter.order === "number" ? chapter.order : 0;
      } catch {
        return 0;
      }
    });
  order = Math.max(0, ...existingOrders) + 1;
}

const chapter = {
  id: chapterId,
  title: title.trim(),
  order,
  questions: [],
};

writeFileSync(chapterFile, `${JSON.stringify(chapter, null, 2)}\n`, "utf8");

console.log(`
已创建章节：${dataLabel}/${courseId}/chapters/${chapterId}.json
  id: ${chapterId}
  title: ${title.trim()}
  order: ${order}
  questions: []（空章节暂时不会显示，需要至少 1 道题）

下一步：
  1. 按 docs/question-format.md 的章节格式填入题目
  2. 运行 npm run validate:data 校验
  3. 刷新闪卡页面，该章节会出现在课程下方
`);
