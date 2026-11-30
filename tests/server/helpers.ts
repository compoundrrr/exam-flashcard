import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Express } from "express";
import type { ChapterMeta, CourseMeta, Question, QuestionOption } from "@shared/contract";
import { createLogger, type Logger } from "../../src/server/infrastructure/logger";

/** Throw-away directory under the OS temp dir; never touches the real `data/`. */
export interface TempDirectory {
  path: string;
  cleanup: () => Promise<void>;
}

export async function makeTempDir(prefix = "exam-flashcards-test-"): Promise<TempDirectory> {
  const directory = await mkdtemp(path.join(tmpdir(), prefix));
  return {
    path: directory,
    cleanup: async () => {
      await rm(directory, { recursive: true, force: true });
    },
  };
}

export async function ensureDir(directory: string): Promise<void> {
  await mkdir(directory, { recursive: true });
}

export async function writeJsonFile(filePath: string, value: unknown): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

export async function writeTextFile(filePath: string, text: string): Promise<void> {
  await ensureDir(path.dirname(filePath));
  await writeFile(filePath, text, "utf8");
}

export function courseMeta(id: string, overrides: Partial<CourseMeta> = {}): CourseMeta {
  return { id, title: `课程 ${id}`, ...overrides };
}

export function chapterMeta(id: string, overrides: Partial<ChapterMeta> = {}): ChapterMeta {
  return { id, title: `章节 ${id}`, ...overrides };
}

/** Chapter file content as written to `chapters/<id>.json`. */
export function chapterFile(
  id: string,
  questions: readonly unknown[],
  overrides: Partial<ChapterMeta> = {},
): Record<string, unknown> {
  return { ...chapterMeta(id, overrides), questions };
}

const CHOICE_OPTIONS: readonly QuestionOption[] = [
  { key: "A", text: "选项 A" },
  { key: "B", text: "选项 B" },
  { key: "C", text: "选项 C" },
  { key: "D", text: "选项 D" },
];

export function singleQuestion(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    type: "single",
    stem: `题干 ${id}`,
    options: CHOICE_OPTIONS.map((option) => ({ ...option })),
    answer: ["A"],
    explanation: `解析 ${id}`,
    ...overrides,
  };
}

export function multipleQuestion(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    type: "multiple",
    stem: `多选题干 ${id}`,
    options: CHOICE_OPTIONS.map((option) => ({ ...option })),
    answer: ["A", "C"],
    explanation: `解析 ${id}`,
    ...overrides,
  };
}

export function judgeQuestion(id: string, overrides: Partial<Question> = {}): Question {
  return {
    id,
    type: "judge",
    stem: `判断题干 ${id}`,
    options: [
      { key: "T", text: "正确" },
      { key: "F", text: "错误" },
    ],
    answer: ["T"],
    explanation: `解析 ${id}`,
    ...overrides,
  };
}

export interface CapturedLogs {
  logger: Logger;
  lines: string[];
}

/** Logger capturing every formatted line (including warn/error) for assertions. */
export function captureLogger(): CapturedLogs {
  const lines: string[] = [];
  const logger = createLogger({
    level: "debug",
    write: (line) => lines.push(line),
    writeError: (line) => lines.push(line),
  });
  return { logger, lines };
}

export function logLines(logs: CapturedLogs, level: "WARN" | "ERROR", fragment: string): string[] {
  return logs.lines.filter((line) => line.includes(` ${level} `) && line.includes(fragment));
}

export interface TestServer {
  baseUrl: string;
  close: () => Promise<void>;
}

/** Listen on an ephemeral 127.0.0.1 port and return a fetch base URL. */
export async function startTestServer(app: Express): Promise<TestServer> {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("测试服务器没有获得 TCP 端口");
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: async () => {
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      server.closeAllConnections();
      await closed;
    },
  };
}

export interface JsonResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<JsonResponse<T>> {
  const response = await fetch(url, init);
  return {
    status: response.status,
    headers: response.headers,
    body: (await response.json()) as T,
  };
}
