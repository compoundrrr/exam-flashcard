import { access, readdir, readFile } from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";
import type { CourseMeta, DataWarning } from "@shared/contract";
import type {
  ChapterResult,
  CourseListResult,
  CourseRepository,
} from "../application/courseRepository";
import type { Chapter } from "../domain/chapter";
import {
  CHAPTER_FILE_SUFFIX,
  CHAPTER_ID_PATTERN,
  chapterIdFromFileName,
  isValidChapterId,
} from "../domain/chapter";
import type { Course } from "../domain/course";
import { COURSE_ID_PATTERN, isValidCourseId } from "../domain/course";
import type { DataIssue } from "../domain/dataIssue";
import { formatDataIssue } from "../domain/dataIssue";
import { ChapterNotFoundError, CourseNotFoundError } from "../domain/errors";
import { COURSE_META_FILE, parseCourseMeta, validateChapterData } from "../domain/validation";
import type { Logger } from "./logger";

const CHAPTERS_DIR = "chapters";
const LEGACY_QUESTIONS_FILE = "questions.json";
const LEGACY_QUESTIONS_DIR = "questions";

/** Result of loading/validating one chapter file. */
export interface ChapterScan {
  fileName: string;
  /** Path relative to the course directory, e.g. `chapters/01-basics.json`. */
  fileLabel: string;
  /** Chapter id derived from the file name (without `.json`). */
  chapterId: string;
  ok: boolean;
  chapter?: Chapter;
  issues: DataIssue[];
  warning?: DataWarning;
}

/** Detailed load/validation result of one course directory (used by `validate:data`). */
export interface CourseScan {
  courseId: string;
  meta?: CourseMeta;
  /** Course-level issues: invalid course.json, missing/empty chapters directory. */
  issues: DataIssue[];
  /** True when a legacy `questions.json` / `questions/` layout was detected. */
  legacyDetected: boolean;
  chapters: ChapterScan[];
  /** True when the course has valid metadata and at least one valid chapter. */
  valid: boolean;
  warnings: DataWarning[];
}

/** Detailed scan result: displayable courses, warnings and per-course diagnostics. */
export interface CourseScanResult {
  courses: Course[];
  warnings: DataWarning[];
  courseScans: CourseScan[];
}

export interface FileCourseRepositoryOptions {
  /** Absolute path of the `data/courses` directory. */
  coursesDir: string;
  logger: Logger;
}

type JsonFileReadResult =
  | { ok: true; data: unknown }
  | { ok: false; issue: DataIssue };

/**
 * Filesystem-backed course repository for the chapter-based data model:
 * `data/courses/<course-id>/course.json` + `chapters/<chapter-id>.json`.
 *
 * Every call re-scans the data directory (no cache) so newly added or fixed
 * content is visible on the next request / page refresh. A broken chapter only
 * removes that chapter; the rest of the course (and the API) stays usable.
 */
export class FileCourseRepository implements CourseRepository {
  private readonly coursesDir: string;
  private readonly logger: Logger;

  constructor(options: FileCourseRepositoryOptions) {
    this.coursesDir = path.resolve(options.coursesDir);
    this.logger = options.logger;
  }

  async listCourses(): Promise<CourseListResult> {
    const scan = await this.scan();
    for (const warning of scan.warnings) {
      this.logWarning(warning);
    }
    return { courses: scan.courses, warnings: scan.warnings };
  }

  async getCourse(courseId: string): Promise<Course> {
    if (!isValidCourseId(courseId)) {
      throw new CourseNotFoundError(
        courseId,
        `课程 id 只能由小写字母、数字和连字符组成（${COURSE_ID_PATTERN.source}）`,
      );
    }
    const scan = await this.loadCourse(courseId);
    for (const warning of scan.warnings) {
      this.logWarning(warning);
    }
    if (!scan.valid || scan.meta === undefined) {
      throw new CourseNotFoundError(courseId, describeCourseScan(scan));
    }
    return { meta: scan.meta, chapters: validChaptersOf(scan.chapters) };
  }

  async getChapter(courseId: string, chapterId: string): Promise<ChapterResult> {
    if (!isValidCourseId(courseId)) {
      throw new CourseNotFoundError(
        courseId,
        `课程 id 只能由小写字母、数字和连字符组成（${COURSE_ID_PATTERN.source}）`,
      );
    }
    if (!isValidChapterId(chapterId)) {
      throw new ChapterNotFoundError(
        courseId,
        chapterId,
        `章节 id 只能由小写字母、数字和连字符组成（${CHAPTER_ID_PATTERN.source}）`,
      );
    }

    const metaResult = await this.loadCourseMeta(courseId);
    if (metaResult.issues.length > 0 || metaResult.meta === undefined) {
      const detail = metaResult.issues.map(formatDataIssue).join("；");
      this.logger.warn(`课程「${courseId}」元数据无效：${detail}`);
      throw new CourseNotFoundError(courseId, detail.length > 0 ? detail : "课程元数据无效");
    }

    const courseDir = path.join(this.coursesDir, courseId);
    const fileLabel = `${CHAPTERS_DIR}/${chapterId}${CHAPTER_FILE_SUFFIX}`;
    const loaded = await this.loadChapterFile(courseDir, chapterId, fileLabel);
    if (loaded.chapter === undefined) {
      const detail = loaded.issues.map(formatDataIssue).join("；");
      this.logger.warn(`课程「${courseId}」章节「${chapterId}」数据无效：${detail}`);
      throw new ChapterNotFoundError(
        courseId,
        chapterId,
        detail.length > 0 ? detail : "章节文件不存在或数据无效",
      );
    }
    return { course: metaResult.meta, chapter: loaded.chapter };
  }

  /** Scan every course directory with detailed issues (used by the validate CLI). */
  async scan(): Promise<CourseScanResult> {
    const directoryNames = await this.listCourseDirectoryNames();
    if (directoryNames === undefined) {
      return { courses: [], warnings: [], courseScans: [] };
    }

    const courseScans: CourseScan[] = [];
    for (const courseId of directoryNames) {
      if (!isValidCourseId(courseId)) {
        const message = `课程目录名不合法：必须匹配 ${COURSE_ID_PATTERN.source}（小写字母、数字、连字符，且不以连字符开头）`;
        courseScans.push({
          courseId,
          issues: [{ message }],
          legacyDetected: false,
          chapters: [],
          valid: false,
          warnings: [{ courseId, message }],
        });
        continue;
      }
      try {
        courseScans.push(await this.loadCourse(courseId));
      } catch (error) {
        this.logger.error(`读取课程目录「${courseId}」失败`, error);
        const message = `读取课程目录失败：${errorMessage(error)}`;
        courseScans.push({
          courseId,
          issues: [{ message }],
          legacyDetected: false,
          chapters: [],
          valid: false,
          warnings: [{ courseId, message }],
        });
      }
    }

    const courses: Course[] = [];
    for (const courseScan of courseScans) {
      if (courseScan.valid && courseScan.meta !== undefined) {
        courses.push({ meta: courseScan.meta, chapters: validChaptersOf(courseScan.chapters) });
      }
    }
    return { courses, warnings: courseScans.flatMap((scan) => scan.warnings), courseScans };
  }

  /** Load metadata + every chapter file of one course, isolating broken chapters. */
  private async loadCourse(courseId: string): Promise<CourseScan> {
    const courseDir = path.join(this.coursesDir, courseId);
    const warnings: DataWarning[] = [];

    const metaResult = await this.loadCourseMeta(courseId);
    if (metaResult.issues.length > 0 || metaResult.meta === undefined) {
      warnings.push({
        courseId,
        message: `课程元数据无效：${metaResult.issues.map(formatDataIssue).join("；")}`,
      });
      return {
        courseId,
        issues: metaResult.issues,
        legacyDetected: false,
        chapters: [],
        valid: false,
        warnings,
      };
    }
    const meta = metaResult.meta;

    const legacyParts: string[] = [];
    if (await pathExists(path.join(courseDir, LEGACY_QUESTIONS_FILE))) {
      legacyParts.push(LEGACY_QUESTIONS_FILE);
    }
    if (await pathExists(path.join(courseDir, LEGACY_QUESTIONS_DIR))) {
      legacyParts.push(`${LEGACY_QUESTIONS_DIR}/`);
    }
    const legacyDetected = legacyParts.length > 0;
    if (legacyDetected) {
      warnings.push({
        courseId,
        message: `检测到旧版题目格式（${legacyParts.join("、")}），已不再支持；请迁移到 chapters/<chapter-id>.json（见 docs/question-format.md；可用 npm run new:chapter -- ${courseId} "<章节名>" 新增章节）`,
      });
    }

    const chaptersDir = path.join(courseDir, CHAPTERS_DIR);
    let entries: Dirent[];
    try {
      entries = await readdir(chaptersDir, { withFileTypes: true });
    } catch (error) {
      const reason =
        getErrorCode(error) === "ENOENT"
          ? "chapters/ 目录不存在"
          : `无法读取 chapters/ 目录：${errorMessage(error)}`;
      const hint =
        getErrorCode(error) === "ENOENT"
          ? `；可用 npm run new:chapter -- ${courseId} "<章节名>" 新增章节`
          : "";
      const message = `没有有效章节：${reason}${hint}`;
      warnings.push({ courseId, message });
      return {
        courseId,
        meta,
        issues: [{ message: reason }],
        legacyDetected,
        chapters: [],
        valid: false,
        warnings,
      };
    }

    const fileNames = entries
      .filter(
        (entry) =>
          entry.isFile() &&
          entry.name.endsWith(CHAPTER_FILE_SUFFIX) &&
          !entry.name.startsWith(".") &&
          !entry.name.startsWith("_"),
      )
      .map((entry) => entry.name)
      .sort();
    if (fileNames.length === 0) {
      const reason = "chapters/ 目录中没有 .json 章节文件（文件名不能以 . 或 _ 开头）";
      const message = `没有有效章节：${reason}；请用 npm run new:chapter -- ${courseId} <chapter-id> "<章节标题>" 创建章节，或按 docs/question-format.md 手写 chapters/<chapter-id>.json`;
      warnings.push({ courseId, message });
      return {
        courseId,
        meta,
        issues: [{ message: reason }],
        legacyDetected,
        chapters: [],
        valid: false,
        warnings,
      };
    }

    const chapterScans: ChapterScan[] = [];
    for (const fileName of fileNames) {
      const chapterId = chapterIdFromFileName(fileName);
      const fileLabel = `${CHAPTERS_DIR}/${fileName}`;
      const loaded = await this.loadChapterFile(courseDir, chapterId, fileLabel);
      let warning: DataWarning | undefined;
      if (loaded.chapter === undefined) {
        warning = {
          courseId,
          chapterId,
          message: `章节「${chapterId}」数据无效：${loaded.issues.map(formatDataIssue).join("；")}`,
        };
        warnings.push(warning);
      }
      chapterScans.push({
        fileName,
        fileLabel,
        chapterId,
        ok: loaded.chapter !== undefined,
        issues: loaded.issues,
        ...(loaded.chapter === undefined ? {} : { chapter: loaded.chapter }),
        ...(warning === undefined ? {} : { warning }),
      });
    }

    const chapters = validChaptersOf(chapterScans);
    const valid = chapters.length > 0;
    const issues: DataIssue[] = [];
    if (!valid) {
      issues.push({
        message: `课程没有有效章节：${chapterScans.length} 个章节文件均校验失败（详见各章节警告）`,
      });
    }
    return { courseId, meta, issues, legacyDetected, chapters: chapterScans, valid, warnings };
  }

  private async loadCourseMeta(
    courseId: string,
  ): Promise<{ meta?: CourseMeta; issues: DataIssue[] }> {
    const read = await this.readJsonFile(
      path.join(this.coursesDir, courseId, COURSE_META_FILE),
      COURSE_META_FILE,
    );
    if (!read.ok) return { issues: [read.issue] };
    return parseCourseMeta(read.data, courseId);
  }

  /** Read and validate one chapter file; never throws for bad data. */
  private async loadChapterFile(
    courseDir: string,
    chapterId: string,
    fileLabel: string,
  ): Promise<{ chapter?: Chapter; issues: DataIssue[] }> {
    const filePath = path.join(courseDir, CHAPTERS_DIR, `${chapterId}${CHAPTER_FILE_SUFFIX}`);
    if (!isPathInside(courseDir, filePath)) {
      return { issues: [{ file: fileLabel, message: "章节文件路径不合法" }] };
    }
    if (!isValidChapterId(chapterId)) {
      return {
        issues: [
          {
            file: fileLabel,
            message: `章节文件名不合法：文件名（不含 .json）必须匹配 ${CHAPTER_ID_PATTERN.source}（小写字母、数字、连字符，且不以连字符开头）`,
          },
        ],
      };
    }
    const read = await this.readJsonFile(filePath, fileLabel);
    if (!read.ok) return { issues: [read.issue] };
    const result = validateChapterData({ chapterId, fileLabel, data: read.data });
    return result.ok ? { chapter: result.chapter, issues: [] } : { issues: result.issues };
  }

  private async listCourseDirectoryNames(): Promise<string[] | undefined> {
    let entries: Dirent[];
    try {
      entries = await readdir(this.coursesDir, { withFileTypes: true });
    } catch (error) {
      if (getErrorCode(error) === "ENOENT") {
        this.logger.warn(`题库目录不存在：${this.coursesDir}（可先创建 data/courses/<course-id>/）`);
        return undefined;
      }
      this.logger.error(`无法读取题库目录：${this.coursesDir}`, error);
      return undefined;
    }
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => !name.startsWith(".") && !name.startsWith("_"))
      .sort();
  }

  private async readJsonFile(
    absolutePath: string,
    fileLabel: string,
  ): Promise<JsonFileReadResult> {
    let text: string;
    try {
      text = await readFile(absolutePath, "utf8");
    } catch (error) {
      return {
        ok: false,
        issue: {
          file: fileLabel,
          message:
            getErrorCode(error) === "ENOENT"
              ? "文件不存在"
              : `无法读取文件：${errorMessage(error)}`,
        },
      };
    }
    try {
      return { ok: true, data: JSON.parse(text) as unknown };
    } catch (error) {
      return { ok: false, issue: { file: fileLabel, message: `JSON 解析失败：${errorMessage(error)}` } };
    }
  }

  private logWarning(warning: DataWarning): void {
    this.logger.warn(`课程「${warning.courseId}」${warning.message}`);
  }
}

function validChaptersOf(chapterScans: readonly ChapterScan[]): Chapter[] {
  return chapterScans
    .filter((scan): scan is ChapterScan & { chapter: Chapter } => scan.chapter !== undefined)
    .map((scan) => scan.chapter);
}

function describeCourseScan(scan: CourseScan): string {
  if (scan.warnings.length === 0) return "课程目录不存在或数据无效";
  return scan.warnings.map((warning) => warning.message).join("；");
}

function isPathInside(parentDir: string, targetPath: string): boolean {
  const relative = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return relative.length > 0 && !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
