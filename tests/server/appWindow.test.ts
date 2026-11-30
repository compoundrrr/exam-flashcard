import { describe, expect, it } from "vitest";
import {
  openAppWindow,
  type AppWindowDependencies,
} from "../../src/server/infrastructure/appWindow";
import { captureLogger } from "./helpers";

interface CommandCall {
  command: string;
  args: string[];
}

interface FakeDependenciesOptions {
  platform?: NodeJS.Platform;
  edgeInstalled?: boolean;
  chromeInstalled?: boolean;
  launchCodes?: number[];
  launchError?: Error;
  appLookupError?: Error;
}

function fakeDependencies(options: FakeDependenciesOptions): {
  deps: AppWindowDependencies;
  launches: CommandCall[];
} {
  const launches: CommandCall[] = [];
  const launchCodes = [...(options.launchCodes ?? [])];

  const deps: AppWindowDependencies = {
    platform: options.platform ?? "darwin",
    logger: captureLogger().logger,
    appExists: (appName) => {
      if (options.appLookupError !== undefined) throw options.appLookupError;
      if (appName === "Microsoft Edge") return options.edgeInstalled === true;
      if (appName === "Google Chrome") return options.chromeInstalled === true;
      return false;
    },
    launch: async (command, args) => {
      launches.push({ command, args: [...args] });
      if (options.launchError !== undefined) throw options.launchError;
      return launchCodes.shift() ?? 0;
    },
  };
  return { deps, launches };
}

const URL = "http://127.0.0.1:4317";

describe("openAppWindow", () => {
  it("macOS 优先使用已安装的 Microsoft Edge --app 模式", async () => {
    const { deps, launches } = fakeDependencies({ edgeInstalled: true, chromeInstalled: true });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches).toEqual([
      { command: "open", args: ["-na", "Microsoft Edge", "--args", `--app=${URL}`] },
    ]);
  });

  it("macOS 没有 Edge 时使用 Google Chrome", async () => {
    const { deps, launches } = fakeDependencies({ chromeInstalled: true });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches[0]?.args).toEqual(["-na", "Google Chrome", "--args", `--app=${URL}`]);
  });

  it("macOS 两者都没安装 → 兜底用默认浏览器打开 URL", async () => {
    const { deps, launches } = fakeDependencies({});

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches).toEqual([{ command: "open", args: [URL] }]);
  });

  it("Edge 启动失败时回退到默认浏览器", async () => {
    const { deps, launches } = fakeDependencies({
      edgeInstalled: true,
      launchCodes: [1, 0],
    });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches).toEqual([
      { command: "open", args: ["-na", "Microsoft Edge", "--args", `--app=${URL}`] },
      { command: "open", args: [URL] },
    ]);
  });

  it("Windows 使用 cmd start 打开默认浏览器", async () => {
    const { deps, launches } = fakeDependencies({ platform: "win32" });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches).toEqual([{ command: "cmd", args: ["/c", "start", "", URL] }]);
  });

  it("Linux 使用 xdg-open", async () => {
    const { deps, launches } = fakeDependencies({ platform: "linux" });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(true);
    expect(launches).toEqual([{ command: "xdg-open", args: [URL] }]);
  });

  it("启动命令抛错时不抛出异常，只返回 false", async () => {
    const { deps, launches } = fakeDependencies({ edgeInstalled: true, launchError: new Error("boom") });

    const opened = await openAppWindow(URL, deps);

    expect(opened).toBe(false);
    expect(launches).toHaveLength(1);
  });

  it("应用探测抛错时不抛出异常，只返回 false", async () => {
    const { deps } = fakeDependencies({ appLookupError: new Error("boom") });

    await expect(openAppWindow(URL, deps)).resolves.toBe(false);
  });
});
