import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runValidateData } from "../../src/server/cli/validateData";
import {
  chapterFile,
  courseMeta,
  ensureDir,
  judgeQuestion,
  makeTempDir,
  singleQuestion,
  writeJsonFile,
  writeTextFile,
  type TempDirectory,
} from "./helpers";

let temp: TempDirectory;
let dataDir: string;
let coursesDir: string;

beforeEach(async () => {
  temp = await makeTempDir();
  dataDir = join(temp.path, "data");
  coursesDir = join(dataDir, "courses");
});

afterEach(async () => {
  await temp.cleanup();
});

interface CliRun {
  code: number;
  output: string;
}

async function runCli(argv: readonly string[]): Promise<CliRun> {
  const lines: string[] = [];
  const code = await runValidateData({
    argv,
    write: (line) => lines.push(line),
    writeError: (line) => lines.push(line),
  });
  return { code, output: lines.join("\n") };
}

interface WriteCourseOptions {
  meta?: Record<string, unknown>;
  chapters?: Record<string, unknown>;
  legacyQuestionsJson?: unknown;
}

async function writeCourse(courseId: string, options: WriteCourseOptions = {}): Promise<void> {
  const courseDir = join(coursesDir, courseId);
  await writeJsonFile(join(courseDir, "course.json"), options.meta ?? courseMeta(courseId));
  for (const [fileName, content] of Object.entries(options.chapters ?? {})) {
    await writeJsonFile(join(courseDir, "chapters", fileName), content);
  }
  if (options.legacyQuestionsJson !== undefined) {
    await writeJsonFile(join(courseDir, "questions.json"), options.legacyQuestionsJson);
  }
}

describe("runValidateData — 课程逐章题库", () => {
  it("data 目录缺失 → 退出码 0 并给出提示", async () => {
    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库目录不存在");
  });

  it("data/courses 为空目录 → 退出码 0 并提示题库为空", async () => {
    await ensureDir(coursesDir);

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库为空");
  });

  it("全部合法 → 退出码 0，逐课程输出章节与题量", async () => {
    await writeCourse("example", {
      chapters: {
        "01-basics.json": chapterFile("01-basics", [singleQuestion("q1"), judgeQuestion("q2")], {
          title: "第 1 章 基础",
          order: 1,
        }),
        "02-more.json": chapterFile("02-more", [singleQuestion("q3")], {
          title: "第 2 章 进阶",
          order: 2,
        }),
      },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("课程：example — 课程 example");
    expect(result.output).toContain("✓ chapters/01-basics.json（id: 01-basics）— 第 1 章 基础（2 题）");
    expect(result.output).toContain("✓ chapters/02-more.json（id: 02-more）— 第 2 章 进阶（1 题）");
    expect(result.output).toContain("汇总：1 门课程、2 个章节、3 道题目全部有效。");
  });

  it("单章坏数据 → 退出码 1，打印章节文件、章节 id、题号与题目 id", async () => {
    await writeCourse("example", {
      chapters: {
        "01-basics.json": chapterFile("01-basics", [singleQuestion("q1")]),
        "02-bad.json": chapterFile("02-bad", [
          singleQuestion("bad-q1", { options: singleQuestion("x").options.slice(0, 2) }),
        ]),
      },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("✓ chapters/01-basics.json");
    expect(result.output).toContain("✗ chapters/02-bad.json（章节 id: 02-bad）数据无效：");
    expect(result.output).toContain("第 1 题");
    expect(result.output).toContain("id: bad-q1");
    expect(result.output).toContain("单选题必须恰好 4 个选项");
    expect(result.output).toContain("1 门课程有效");
  });

  it("章节题数为 0 → 退出码 1 且提示至少 1 题", async () => {
    await writeCourse("example", {
      chapters: { "01-empty.json": chapterFile("01-empty", []) },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("章节至少需要 1 道题目");
    expect(result.output).toContain("课程没有有效章节");
  });

  it("chapters/ 目录缺失 → 退出码 1，提示创建章节", async () => {
    await writeCourse("example");

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("没有有效章节");
    expect(result.output).toContain("chapters/ 目录不存在");
    expect(result.output).toContain("npm run new:chapter");
  });

  it("chapters/ 目录存在但没有 .json 文件 → 退出码 1 且提示 new:chapter / 文档", async () => {
    await writeCourse("example");
    await writeTextFile(join(coursesDir, "example", "chapters", "notes.txt"), "not a chapter");

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("没有 .json 章节文件");
    expect(result.output).toContain("npm run new:chapter");
    expect(result.output).not.toContain("没有有效章节：没有有效章节");
  });

  it("检测到旧版 questions.json → 退出码 1 并提示迁移", async () => {
    await writeCourse("legacy", { legacyQuestionsJson: [singleQuestion("q1")] });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("旧版题目格式");
    expect(result.output).toContain("chapters/<chapter-id>.json");
  });

  it("课程元数据无效 → 退出码 1，定位 course.json", async () => {
    await writeCourse("example", {
      meta: { id: "wrong-id", title: "坏元数据" },
      chapters: { "01-x.json": chapterFile("01-x", [singleQuestion("q1")]) },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("✗ 课程「example」元数据无效");
    expect(result.output).toContain("course.json");
    expect(result.output).toContain("必须与目录名");
  });

  it("章节 id 与文件名不一致 → 退出码 1，错误信息含文件名", async () => {
    await writeCourse("example", {
      chapters: { "02-y.json": chapterFile("02-other", [singleQuestion("q1")]) },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("章节 id「02-other」必须与文件名「02-y.json」一致");
  });

  it("坏数据中 schema 失败的同 id 题仍报重复并指出首次位置", async () => {
    await writeCourse("example", {
      chapters: {
        "01-dup.json": chapterFile("01-dup", [
          { ...singleQuestion("dup-1"), stem: "" },
          singleQuestion("dup-1"),
        ]),
      },
    });

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("题干 stem 不能为空");
    expect(result.output).toContain(
      "题目 id「dup-1」重复：已在 chapters/01-dup.json 第 1 题出现",
    );
  });

  it("配置错误 → 退出码 2", async () => {
    const result = await runCli(["--port", "not-a-port", "--data-dir", dataDir]);

    expect(result.code).toBe(2);
    expect(result.output).toContain("配置错误");
  });

  it("--help → 退出码 0 并显示章节格式说明", async () => {
    const result = await runCli(["--help"]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库数据校验（课程逐章题库）");
    expect(result.output).toContain("chapters/<章节>.json");
  });
});
