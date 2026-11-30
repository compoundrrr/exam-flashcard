import { access, readdir, readFile } from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";
import type { DataWarning } from "@shared/contract";
import type { CourseListResult, CourseRepository } from "../application/courseRepository";
import type { Course } from "../domain/course";
import { COURSE_ID_PATTERN, isValidCourseId } from "../domain/course";
import type { DataIssue } from "../domain/dataIssue";
import { formatDataIssue } from "../domain/dataIssue";
import { CourseNotFoundError } from "../domain/errors";
import type { CourseValidationResult, QuestionSource } from "../domain/validation";
import { validateCourseData } from "../domain/validation";
import type { Logger } from "./logger";

const COURSE_META_FILE = "course.json";
const SINGLE_QUESTIONS_FILE = "questions.json";
const QUESTIONS_DIR = "questions";

export interface CourseScanFailure {
  courseId: string;
  issues: DataIssue[];
}

/** Detailed scan result; `failures` keeps file/question context for the validate CLI. */
export interface CourseScanResult {
  courses: Course[];
  failures: CourseScanFailure[];
}

export interface FileCourseRepositoryOptions {
  /** Absolute path of the `data/courses` directory. */
  coursesDir: string;
  logger: Logger;
}

/**
 * Filesystem-backed course repository.
 *
 * Every call re-scans the data directory (no cache) so newly added or fixed
 * content is visible on the next request / page refresh. Unreadable or invalid
 * course directories are reported as warnings instead of throwing.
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
    const warnings: DataWarning[] = scan.failures.map((failure) => ({
      courseId: failure.courseId,
      message: `数据无效：${failure.issues.map(formatDataIssue).join("；")}`,
    }));
    for (const warning of warnings) {
      this.logger.warn(`课程「${warning.courseId}」${warning.message}`);
    }
    return { courses: scan.courses, warnings };
  }

  async getCourse(courseId: string): Promise<Course> {
    if (!isValidCourseId(courseId)) {
      throw new CourseNotFoundError(
        courseId,
        `课程 id 只能由小写字母、数字和连字符组成（${COURSE_ID_PATTERN.source}）`,
      );
    }
    const result = await this.loadCourse(courseId);
    if (!result.ok) {
      const detail = result.issues.map(formatDataIssue).join("；");
      this.logger.warn(`课程「${courseId}」数据无效：${detail}`);
      throw new CourseNotFoundError(courseId, detail.length > 0 ? detail : "课程目录不存在或数据无效");
    }
    return result.course;
  }

  /** Scan all course directories with detailed issues (used by `validate:data`). */
  async scan(): Promise<CourseScanResult> {
    const directoryNames = await this.listCourseDirectoryNames();
    if (directoryNames === undefined) return { courses: [], failures: [] };

    const courses: Course[] = [];
    const failures: CourseScanFailure[] = [];
    for (const courseId of directoryNames) {
      if (!isValidCourseId(courseId)) {
        failures.push({
          courseId,
          issues: [
            {
              message: `课程目录名不合法：必须匹配 ${COURSE_ID_PATTERN.source}（小写字母、数字、连字符，且不以连字符开头）`,
            },
          ],
        });
        continue;
      }
      try {
        const result = await this.loadCourse(courseId);
        if (result.ok) {
          courses.push(result.course);
        } else {
          failures.push({ courseId, issues: result.issues });
        }
      } catch (error) {
        this.logger.error(`读取课程目录「${courseId}」失败`, error);
        failures.push({ courseId, issues: [{ message: `读取课程目录失败：${errorMessage(error)}` }] });
      }
    }
    return { courses, failures };
  }

  /** Directory names are separated from their data so path traversal stays impossible. */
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

  private async loadCourse(courseId: string): Promise<CourseValidationResult> {
    const courseDir = path.join(this.coursesDir, courseId);
    const issues: DataIssue[] = [];

    const meta = await this.readJsonFile(path.join(courseDir, COURSE_META_FILE), COURSE_META_FILE, issues);
    const questionSources = await this.readQuestionSources(courseDir, issues);
    if (issues.length > 0) {
      return { ok: false, issues };
    }
    return validateCourseData({ directoryName: courseId, meta, questionSources });
  }

  /** Read `questions.json` or every `questions/*.json` file (sorted by file name). */
  private async readQuestionSources(
    courseDir: string,
    issues: DataIssue[],
  ): Promise<QuestionSource[]> {
    const singleFilePath = path.join(courseDir, SINGLE_QUESTIONS_FILE);
    const questionsDirPath = path.join(courseDir, QUESTIONS_DIR);
    const [hasSingleFile, hasQuestionsDir] = await Promise.all([
      pathExists(singleFilePath),
      pathExists(questionsDirPath),
    ]);

    if (hasSingleFile && hasQuestionsDir) {
      issues.push({
        message: `同时存在 ${SINGLE_QUESTIONS_FILE} 与 ${QUESTIONS_DIR}/，请只保留一种题目来源`,
      });
      return [];
    }
    if (hasSingleFile) {
      const data = await this.readJsonFile(singleFilePath, SINGLE_QUESTIONS_FILE, issues);
      return [{ file: SINGLE_QUESTIONS_FILE, data }];
    }
    if (!hasQuestionsDir) {
      issues.push({
        message: `缺少题目来源：请提供 ${SINGLE_QUESTIONS_FILE} 或 ${QUESTIONS_DIR}/ 目录`,
      });
      return [];
    }

    let entries: Dirent[];
    try {
      entries = await readdir(questionsDirPath, { withFileTypes: true });
    } catch (error) {
      issues.push({ file: `${QUESTIONS_DIR}/`, message: `无法读取题目目录：${errorMessage(error)}` });
      return [];
    }
    const fileNames = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
      .map((entry) => entry.name)
      .sort();
    if (fileNames.length === 0) {
      issues.push({ file: `${QUESTIONS_DIR}/`, message: "目录中没有 .json 题目文件" });
      return [];
    }

    const sources: QuestionSource[] = [];
    for (const fileName of fileNames) {
      const fileLabel = `${QUESTIONS_DIR}/${fileName}`;
      const data = await this.readJsonFile(path.join(questionsDirPath, fileName), fileLabel, issues);
      sources.push({ file: fileLabel, data });
    }
    return sources;
  }

  /** Read + parse a JSON file; on failure record an issue and return undefined. */
  private async readJsonFile(
    absolutePath: string,
    fileLabel: string,
    issues: DataIssue[],
  ): Promise<unknown> {
    let text: string;
    try {
      text = await readFile(absolutePath, "utf8");
    } catch (error) {
      if (getErrorCode(error) === "ENOENT") {
        issues.push({ file: fileLabel, message: "文件不存在" });
      } else {
        issues.push({ file: fileLabel, message: `无法读取文件：${errorMessage(error)}` });
      }
      return undefined;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch (error) {
      issues.push({ file: fileLabel, message: `JSON 解析失败：${errorMessage(error)}` });
      return undefined;
    }
  }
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
