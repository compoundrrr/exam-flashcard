import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runValidateData } from "../../src/server/cli/validateData";
import {
  ensureDir,
  makeTempDir,
  singleQuestion,
  writeJsonFile,
  type TempDirectory,
} from "./helpers";

let temp: TempDirectory;
let dataDir: string;

beforeEach(async () => {
  temp = await makeTempDir();
  dataDir = join(temp.path, "data");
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

describe("runValidateData", () => {
  it("data 目录缺失 → 退出码 0 并给出提示", async () => {
    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库目录不存在");
  });

  it("data/courses 为空目录 → 退出码 0 并提示题库为空", async () => {
    await ensureDir(join(dataDir, "courses"));

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库为空");
  });

  it("合法数据 → 退出码 0，列出课程与题目数", async () => {
    const courseDir = join(dataDir, "courses", "demo");
    await writeJsonFile(join(courseDir, "course.json"), { id: "demo", title: "演示课程" });
    await writeJsonFile(join(courseDir, "questions.json"), [singleQuestion("q1"), singleQuestion("q2")]);

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("✓ demo — 演示课程（2 道题）");
    expect(result.output).toContain("全部有效");
  });

  it("坏数据 → 退出码 1，打印文件路径与题目 id", async () => {
    const courseDir = join(dataDir, "courses", "broken");
    await writeJsonFile(join(courseDir, "course.json"), { id: "broken", title: "坏课程" });
    await writeJsonFile(join(courseDir, "questions.json"), [
      singleQuestion("broken-q1", { options: singleQuestion("x").options.slice(0, 2) }),
    ]);

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("✗ 课程「broken」数据无效");
    expect(result.output).toContain("questions.json");
    expect(result.output).toContain("第 1 题");
    expect(result.output).toContain("id: broken-q1");
    expect(result.output).toContain("单选题必须恰好 4 个选项");
  });

  it("部分有效部分无效 → 退出码 1，两者都输出", async () => {
    const validDir = join(dataDir, "courses", "good");
    await writeJsonFile(join(validDir, "course.json"), { id: "good", title: "好课程" });
    await writeJsonFile(join(validDir, "questions.json"), [singleQuestion("g1")]);
    const invalidDir = join(dataDir, "courses", "bad");
    await writeJsonFile(join(invalidDir, "course.json"), { id: "bad", title: "坏课程" });
    await writeJsonFile(join(invalidDir, "questions.json"), [singleQuestion("b1", { answer: [] })]);

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("✓ good — 好课程（1 道题）");
    expect(result.output).toContain("✗ 课程「bad」数据无效");
    expect(result.output).toContain("1 门课程有效（1 道题目），1 门课程数据无效");
  });

  it("坏数据中 schema 失败的同 id 题仍报重复并指出首次位置", async () => {
    const courseDir = join(dataDir, "courses", "dup-course");
    await writeJsonFile(join(courseDir, "course.json"), { id: "dup-course", title: "重复 id 课程" });
    await writeJsonFile(join(courseDir, "questions.json"), [
      { ...singleQuestion("dup-1"), stem: "" },
      singleQuestion("dup-1"),
    ]);

    const result = await runCli(["--data-dir", dataDir]);

    expect(result.code).toBe(1);
    expect(result.output).toContain("题干 stem 不能为空");
    expect(result.output).toContain("题目 id「dup-1」重复：已在 questions.json 第 1 题出现");
  });

  it("配置错误 → 退出码 2", async () => {
    const result = await runCli(["--port", "not-a-port", "--data-dir", dataDir]);

    expect(result.code).toBe(2);
    expect(result.output).toContain("配置错误");
  });

  it("--help → 退出码 0 并显示用法", async () => {
    const result = await runCli(["--help"]);

    expect(result.code).toBe(0);
    expect(result.output).toContain("题库数据校验");
    expect(result.output).toContain("npx tsx src/server/cli/validateData.ts");
  });
});
