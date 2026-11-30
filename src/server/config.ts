import path from "node:path";
import { fileURLToPath } from "node:url";

/** Default local port of the API / web server. */
export const DEFAULT_PORT = 4317;

/** Default listen address: the app is a local-only tool. */
export const DEFAULT_HOST = "127.0.0.1";

/** Thrown for invalid CLI arguments / environment variables. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface ServerConfig {
  /** Absolute path of the repository root (parent of `src/` and `dist/`). */
  projectRoot: string;
  port: number;
  host: string;
  /** Absolute path of the `data` directory. */
  dataDir: string;
  /** Absolute path of the built web client (`dist/web`). */
  webDistDir: string;
  /** Whether to open the app window once the server is listening. */
  openWindow: boolean;
}

export interface LoadConfigOptions {
  /** CLI arguments without the node/script prefix, e.g. `process.argv.slice(2)`. */
  argv?: readonly string[];
  env?: NodeJS.ProcessEnv;
  /** `import.meta.url` of the caller; lets both `src/server` and `dist/server` find the project root. */
  moduleUrl?: string;
}

export const HELP_TEXT = `exam-flashcards 服务端

用法：
  npm run dev:server -- [选项]          # 开发模式（tsx watch）
  node dist/server/index.js [选项]      # 生产模式（需先 npm run build）

选项：
  --port <端口>          监听端口（默认 ${DEFAULT_PORT}，环境变量 PORT）
  --host <地址>          监听地址（默认 ${DEFAULT_HOST}，环境变量 HOST）
  --data-dir <目录>      题库根目录（默认 <项目根>/data，环境变量 DATA_DIR）
  --web-dist-dir <目录>  前端构建产物目录（默认 <项目根>/dist/web，环境变量 WEB_DIST_DIR）
  --no-open              启动后不自动打开应用窗口（环境变量 NO_OPEN=true）
  --help, -h             显示本帮助

题库结构：<data-dir>/courses/<course-id>/course.json + chapters/<chapter-id>.json（每章一个文件）`;

const TRUTHY = /^(1|true|yes|on)$/i;
const FALSY = /^(0|false|no|off)$/i;
const VALUE_FLAGS = new Set(["--port", "--host", "--data-dir", "--web-dist-dir"]);

type ParsedArgs = Map<string, string | true>;

/**
 * Resolve the repository root from a module that lives either in `src/server`
 * (tsx) or in `dist/server` (esbuild output). Both sit two levels below the root.
 */
export function computeProjectRoot(moduleUrl: string): string {
  if (!moduleUrl.startsWith("file:")) {
    throw new ConfigError(`无法定位项目根目录：配置模块必须来自文件（收到 ${moduleUrl}）`);
  }
  return path.resolve(fileURLToPath(new URL("../../", moduleUrl)));
}

/** Parse CLI args, environment variables and defaults into a validated config. */
export function loadConfig(options: LoadConfigOptions = {}): ServerConfig {
  const projectRoot = computeProjectRoot(options.moduleUrl ?? import.meta.url);
  const env = options.env ?? process.env;
  const parsed = parseArgv(options.argv ?? process.argv.slice(2));

  if (parsed.has("--help")) {
    throw new ConfigError(HELP_TEXT);
  }

  const port = parsePort(pick(parsed.get("--port"), env.PORT) ?? String(DEFAULT_PORT));
  const host = (pick(parsed.get("--host"), env.HOST) ?? DEFAULT_HOST).trim();
  if (host.length === 0) {
    throw new ConfigError("监听地址不能为空");
  }

  const dataDir = resolveConfiguredPath(pick(parsed.get("--data-dir"), env.DATA_DIR) ?? "data", projectRoot, "题库目录");
  const webDistDir = resolveConfiguredPath(
    pick(parsed.get("--web-dist-dir"), env.WEB_DIST_DIR) ?? path.join("dist", "web"),
    projectRoot,
    "前端构建目录",
  );

  return {
    projectRoot,
    port,
    host,
    dataDir,
    webDistDir,
    openWindow: parseOpenWindow(parsed, env),
  };
}

function parseArgv(argv: readonly string[]): ParsedArgs {
  const parsed: ParsedArgs = new Map();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    if (arg === "-h") {
      parsed.set("--help", true);
      continue;
    }
    if (!arg.startsWith("-")) {
      throw new ConfigError(`无法识别的参数：${arg}`);
    }
    const equalsIndex = arg.indexOf("=");
    const name = equalsIndex === -1 ? arg : arg.slice(0, equalsIndex);
    const inlineValue = equalsIndex === -1 ? undefined : arg.slice(equalsIndex + 1);

    if (name === "--no-open") {
      if (inlineValue !== undefined) throw new ConfigError("--no-open 不接受参数值");
      parsed.set(name, true);
      continue;
    }
    if (name === "--help") {
      parsed.set("--help", true);
      continue;
    }
    if (!VALUE_FLAGS.has(name)) {
      throw new ConfigError(`未知参数：${name}（使用 --help 查看可用参数）`);
    }

    let value = inlineValue;
    if (value === undefined) {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("-")) {
        throw new ConfigError(`参数 ${name} 需要一个值`);
      }
      value = next;
      index += 1;
    }
    if (value.length === 0) {
      throw new ConfigError(`参数 ${name} 需要一个非空值`);
    }
    parsed.set(name, value);
  }
  return parsed;
}

/** Return the first defined, non-empty string. */
function pick(...values: readonly (string | true | undefined)[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) return value.trim();
  }
  return undefined;
}

function parsePort(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new ConfigError(`端口必须是整数（收到「${raw}」）`);
  }
  const port = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new ConfigError(`端口必须在 1–65535 之间（收到 ${port}）`);
  }
  return port;
}

function parseOpenWindow(parsed: ParsedArgs, env: NodeJS.ProcessEnv): boolean {
  if (parsed.has("--no-open")) return false;
  const raw = env.NO_OPEN?.trim();
  if (raw === undefined || raw.length === 0) return true;
  if (TRUTHY.test(raw)) return false;
  if (FALSY.test(raw)) return true;
  throw new ConfigError(`NO_OPEN 只能是 true/false（收到「${raw}」）`);
}

function resolveConfiguredPath(value: string, projectRoot: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new ConfigError(`${label}配置不能为空`);
  return path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(projectRoot, trimmed);
}
