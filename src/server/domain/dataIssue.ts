/**
 * One problem found while loading a course directory.
 * Issues are collected instead of thrown so a broken course cannot take the API down.
 */
export interface DataIssue {
  /** Path relative to the course directory, e.g. `course.json` or `questions/02.json`. */
  file?: string;
  /** 1-based position of the question inside its file (when applicable). */
  questionIndex?: number;
  /** Question id, when it could be read from the data. */
  questionId?: string;
  /** Human-readable description of the problem. */
  message: string;
}

/** Render an issue as a single line with file / question context for logs and the CLI. */
export function formatDataIssue(issue: DataIssue): string {
  const parts: string[] = [issue.file ?? "课程目录"];
  if (issue.questionIndex !== undefined) {
    parts.push(`第 ${issue.questionIndex} 题`);
  }
  let location = parts.join(" ");
  if (issue.questionId !== undefined && issue.questionId.length > 0) {
    location += `（id: ${issue.questionId}）`;
  }
  return `${location}：${issue.message}`;
}
