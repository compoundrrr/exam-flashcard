import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Logger } from "./logger";

/**
 * Opens the URL in a chromeless app window without Electron.
 *
 * macOS: prefer an installed Edge / Chrome (checked via their `.app` bundles)
 * and use `open -na "<App>" --args --app=<url>`; when neither exists fall back
 * to the default browser via `open <url>`.
 * Windows / Linux degrade to the default browser.
 *
 * The launcher and app lookup are injectable so this can be unit-tested
 * without launching real windows.
 */

export type CommandRunner = (command: string, args: readonly string[]) => Promise<number>;

export interface AppWindowDependencies {
  platform?: NodeJS.Platform;
  logger?: Logger;
  /** Launches a command detached from the server process. */
  launch?: CommandRunner;
  /** macOS only: returns true when the named application bundle exists. */
  appExists?: (appName: string) => boolean;
}

/** Browser candidates on macOS, most preferred first. */
const MACOS_APP_CANDIDATES = ["Microsoft Edge", "Google Chrome"] as const;

/**
 * Open `url` in an app window (or the default browser).
 * Returns true when a window was requested successfully. Never throws.
 */
export async function openAppWindow(url: string, dependencies: AppWindowDependencies = {}): Promise<boolean> {
  const platform = dependencies.platform ?? process.platform;
  const logger = dependencies.logger;
  const launch = dependencies.launch ?? launchDetached;
  const appExists = dependencies.appExists ?? macAppExists;

  try {
    if (platform === "darwin") {
      for (const appName of MACOS_APP_CANDIDATES) {
        if (!appExists(appName)) continue;
        logger?.info(`使用 ${appName} 的应用窗口模式打开：${url}`);
        const launched = await launch("open", ["-na", appName, "--args", `--app=${url}`]);
        if (launched === 0) return true;
        logger?.warn(`${appName} 启动失败（退出码 ${launched}），尝试其他方式。`);
        continue;
      }
      logger?.info(`未找到 Edge/Chrome，使用默认浏览器打开：${url}`);
      return (await launch("open", [url])) === 0;
    }

    if (platform === "win32") {
      logger?.info(`使用默认浏览器打开：${url}`);
      return (await launch("cmd", ["/c", "start", "", url])) === 0;
    }

    logger?.info(`使用默认浏览器打开：${url}`);
    return (await launch("xdg-open", [url])) === 0;
  } catch (error) {
    logger?.warn("自动打开应用窗口失败，请手动访问该地址。", error);
    return false;
  }
}

/** Check the usual macOS install locations for `<AppName>.app`. */
function macAppExists(appName: string): boolean {
  const locations = ["/Applications", path.join(homedir(), "Applications")];
  return locations.some((directory) => existsSync(path.join(directory, `${appName}.app`)));
}

/** Default launcher: starts the process detached, ignores stdio, resolves 0 on spawn. */
function launchDetached(command: string, args: readonly string[]): Promise<number> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = (code: number): void => {
      if (settled) return;
      settled = true;
      resolve(code);
    };
    try {
      const child = spawn(command, [...args], { detached: true, stdio: "ignore" });
      child.unref();
      child.once("error", () => settle(-1));
      child.once("spawn", () => settle(0));
    } catch {
      settle(-1);
    }
  });
}
