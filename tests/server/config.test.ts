import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ConfigError,
  DEFAULT_HOST,
  DEFAULT_PORT,
  computeProjectRoot,
  loadConfig,
} from "../../src/server/config";

const repoRoot = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const srcModuleUrl = new URL("../../src/server/index.ts", import.meta.url).href;
const distModuleUrl = new URL("../../dist/server/index.js", import.meta.url).href;

function load(argv: readonly string[], env: NodeJS.ProcessEnv = {}) {
  return loadConfig({ argv, env, moduleUrl: srcModuleUrl });
}

describe("computeProjectRoot", () => {
  it("src/server 与 dist/server 都解析到项目根目录", () => {
    expect(computeProjectRoot(srcModuleUrl)).toBe(repoRoot);
    expect(computeProjectRoot(distModuleUrl)).toBe(repoRoot);
  });

  it("拒绝非 file: 模块 URL", () => {
    expect(() => computeProjectRoot("https://example.com/server.js")).toThrow(ConfigError);
  });
});

describe("loadConfig", () => {
  it("默认配置：127.0.0.1:4317、data 与 dist/web、自动打开窗口", () => {
    const config = load([]);

    expect(config.projectRoot).toBe(repoRoot);
    expect(config.port).toBe(DEFAULT_PORT);
    expect(config.host).toBe(DEFAULT_HOST);
    expect(config.dataDir).toBe(path.join(repoRoot, "data"));
    expect(config.webDistDir).toBe(path.join(repoRoot, "dist", "web"));
    expect(config.openWindow).toBe(true);
  });

  it("CLI 参数优先于环境变量", () => {
    const config = load(
      ["--port", "5000", "--host", "0.0.0.0", "--data-dir", "fixtures", "--no-open"],
      { PORT: "6000", HOST: "127.0.0.2", DATA_DIR: "/env/data", NO_OPEN: "false" },
    );

    expect(config.port).toBe(5000);
    expect(config.host).toBe("0.0.0.0");
    expect(config.dataDir).toBe(path.join(repoRoot, "fixtures"));
    expect(config.openWindow).toBe(false);
  });

  it("支持 --flag=value 形式与绝对路径", () => {
    const config = load(["--port=5002", "--data-dir=/tmp/fixtures", "--web-dist-dir=/tmp/web"]);

    expect(config.port).toBe(5002);
    expect(config.dataDir).toBe("/tmp/fixtures");
    expect(config.webDistDir).toBe("/tmp/web");
  });

  it("读取 PORT / HOST / DATA_DIR / WEB_DIST_DIR 环境变量", () => {
    const config = load([], {
      PORT: "5001",
      HOST: "127.0.0.2",
      DATA_DIR: "/tmp/data-env",
      WEB_DIST_DIR: "/tmp/web-env",
    });

    expect(config.port).toBe(5001);
    expect(config.host).toBe("127.0.0.2");
    expect(config.dataDir).toBe("/tmp/data-env");
    expect(config.webDistDir).toBe("/tmp/web-env");
  });

  it("NO_OPEN/--no-open 控制窗口自动打开", () => {
    expect(load([], { NO_OPEN: "1" }).openWindow).toBe(false);
    expect(load([], { NO_OPEN: "true" }).openWindow).toBe(false);
    expect(load([], { NO_OPEN: "0" }).openWindow).toBe(true);
    expect(load(["--no-open"]).openWindow).toBe(false);
  });

  it("非法端口 → ConfigError", () => {
    expect(() => load(["--port", "abc"])).toThrow(ConfigError);
    expect(() => load(["--port", "0"])).toThrow(/1–65535/);
    expect(() => load(["--port", "70000"])).toThrow(/1–65535/);
    expect(() => load([], { PORT: "12.5" })).toThrow(ConfigError);
  });

  it("未知参数 / 缺少参数值 → ConfigError", () => {
    expect(() => load(["--nope"])).toThrow(/未知参数/);
    expect(() => load(["--port"])).toThrow(/需要一个值/);
    expect(() => load(["positional"])).toThrow(/无法识别的参数/);
    expect(() => load(["--no-open=true"])).toThrow(ConfigError);
  });

  it("NO_OPEN 非法值 → ConfigError", () => {
    expect(() => load([], { NO_OPEN: "maybe" })).toThrow(ConfigError);
  });

  it("--help 抛出 HELP_TEXT（由入口打印）", () => {
    expect(() => load(["--help"])).toThrow(/--no-open/);
    expect(() => load(["-h"])).toThrow(/--no-open/);
  });
});
