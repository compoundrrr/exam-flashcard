#!/usr/bin/env node
/**
 * 新建一门课程的数据目录。
 *
 * 用法：
 *   npm run new:course -- <slug> "<课程名>" [--order <数字>]
 *
 * 只创建 course.json 与 chapters/ 目录，不触碰任何代码。
 * 章节题目文件用 `npm run new:chapter` 创建。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// 与后端一致：DATA_DIR 指向 data 根目录，课程位于 <data 根>/courses/。
const dataRoot = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(root, "data");
const coursesDir = join(dataRoot, "courses");
const dataLabel = process.env.DATA_DIR ? join(dataRoot, "courses") : "data/courses";
const slugPattern = /^[a-z0-9][a-z0-9-]*$/;

function fail(message) {
  console.error(`\n[new:course] ${message}\n`);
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
    console.log('用法: npm run new:course -- <slug> "<课程名>" [--order <数字>]');
    process.exit(0);
  } else {
    positional.push(arg);
  }
}

const [slug, title] = positional;
if (!slug || !title) {
  fail('缺少参数。用法: npm run new:course -- <slug> "<课程名>" [--order <数字>]');
}
if (!slugPattern.test(slug)) {
  fail("slug 只能包含小写字母、数字和连字符，且不能以连字符开头。例如 medical-ai");
}
if (title.trim().length === 0) {
  fail("课程名不能为空。");
}

mkdirSync(coursesDir, { recursive: true });

const courseDir = join(coursesDir, slug);
if (existsSync(courseDir)) {
  fail(`目录已存在：${dataLabel}/${slug}`);
}

// 未显式指定 order 时，排到已有课程之后。
let order = orderOption === undefined ? undefined : Number.parseInt(orderOption, 10);
if (order !== undefined && !Number.isInteger(order)) {
  fail("--order 必须是整数。");
}
if (order === undefined) {
  const existingOrders = readdirSync(coursesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && !entry.name.startsWith("_"))
    .map((entry) => {
      try {
        const meta = JSON.parse(readFileSync(join(coursesDir, entry.name, "course.json"), "utf8"));
        return typeof meta.order === "number" ? meta.order : 0;
      } catch {
        return 0;
      }
    });
  order = Math.max(0, ...existingOrders) + 1;
}

mkdirSync(courseDir, { recursive: true });

const course = {
  id: slug,
  title: title.trim(),
  description: "期末考试复习题库（按章节持续补充中）",
  order,
};

writeFileSync(join(courseDir, "course.json"), `${JSON.stringify(course, null, 2)}\n`, "utf8");
mkdirSync(join(courseDir, "chapters"), { recursive: true });

console.log(`
已创建课程：${dataLabel}/${slug}/
  ├─ course.json    课程元数据
  └─ chapters/      章节目录（当前为空，课程在至少有一个有效章节后才会显示）

下一步：
  1. 创建章节：npm run new:chapter -- ${slug} 01-first "第 1 章 章节名"
  2. 按 docs/question-format.md 的格式往章节文件里写题
  3. 运行 npm run validate:data 校验
  4. 刷新闪卡页面即可看到课程与章节
`);
