export type LogLevel = "debug" | "info" | "warn" | "error";

/** Minimal logging facade so infrastructure/app code does not depend on console. */
export interface Logger {
  debug(message: string, ...details: unknown[]): void;
  info(message: string, ...details: unknown[]): void;
  warn(message: string, ...details: unknown[]): void;
  error(message: string, ...details: unknown[]): void;
}

export interface LoggerOptions {
  /** Minimum level to emit (default `info`). */
  level?: LogLevel;
  /** Drop all output (useful in tests). */
  silent?: boolean;
  /** Sink for debug/info/warn lines (default `console.log`). */
  write?: (line: string) => void;
  /** Sink for error lines (default `console.error`). */
  writeError?: (line: string) => void;
  /** Clock injection for deterministic output in tests. */
  now?: () => Date;
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Create a logger writing timestamped, level-prefixed lines to the console. */
export function createLogger(options: LoggerOptions = {}): Logger {
  const minimumPriority = LEVEL_PRIORITY[options.level ?? "info"];
  const write = options.write ?? ((line: string) => console.log(line));
  const writeError = options.writeError ?? ((line: string) => console.error(line));
  const now = options.now ?? (() => new Date());

  const emit = (level: LogLevel, message: string, details: readonly unknown[]): void => {
    if (options.silent === true || LEVEL_PRIORITY[level] < minimumPriority) return;
    const timestamp = now().toTimeString().slice(0, 8);
    const line = `[${timestamp}] ${level.toUpperCase().padEnd(5)} ${message}`;
    const sink = level === "error" ? writeError : write;
    sink(line);
    for (const detail of details) {
      sink(formatDetail(detail));
    }
  };

  return {
    debug: (message, ...details) => emit("debug", message, details),
    info: (message, ...details) => emit("info", message, details),
    warn: (message, ...details) => emit("warn", message, details),
    error: (message, ...details) => emit("error", message, details),
  };
}

/** A logger that discards everything; handy for tests and the validate CLI. */
export function createSilentLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}

function formatDetail(detail: unknown): string {
  if (detail instanceof Error) {
    return detail.stack ?? `${detail.name}: ${detail.message}`;
  }
  if (typeof detail === "string") return detail;
  try {
    return JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}
