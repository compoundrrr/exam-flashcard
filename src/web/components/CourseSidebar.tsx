import { useLayoutEffect, useRef } from "react";
import type { CourseSummary } from "@shared/contract";
import { formatExamDate } from "../model/quiz";
import { ALL_CHAPTERS_LABEL, type QuestionSelection } from "../model/selection";
import { blurAfterPointerActivation } from "../lib/interaction";
import { BookmarkIcon, ChevronIcon, MistakeBookIcon } from "./icons";
import { SidebarListSkeleton } from "./LoadingSkeleton";

interface CourseSidebarProps {
  courses: CourseSummary[];
  selection: QuestionSelection | null;
  expandedCourseIds: ReadonlySet<string>;
  loading: boolean;
  failed?: boolean;
  /** Live mistake-notebook count shown next to the notebook entry. */
  notebookCount: number;
  /** Notebook view: the notebook entry is the current destination. */
  notebookActive: boolean;
  onSelect: (selection: QuestionSelection) => void;
  onToggleExpand: (courseId: string) => void;
  onOpenNotebook: () => void;
}

function examLabel(course: CourseSummary): string | null {
  if (!course.examDate) return null;
  const formatted = formatExamDate(course.examDate);
  return formatted ? `${formatted}考试` : null;
}

/**
 * Keep the active chip inside its horizontal scroll container (phone chip
 * rows). Only the container's scrollLeft is touched, so the page itself never
 * jumps; instant scrolling also respects prefers-reduced-motion.
 */
function revealActiveChip(container: HTMLDivElement | null): void {
  if (!container) return;
  const active = container.querySelector<HTMLElement>('[aria-current="true"]');
  if (!active) return;
  const containerRect = container.getBoundingClientRect();
  if (containerRect.width === 0) return; // hidden (e.g. desktop layout)
  const chipRect = active.getBoundingClientRect();
  const edgePadding = 12;
  const overflowLeft = chipRect.left - (containerRect.left + edgePadding);
  const overflowRight = chipRect.right - (containerRect.right - edgePadding);
  if (overflowLeft < 0) {
    container.scrollLeft += overflowLeft;
  } else if (overflowRight > 0) {
    container.scrollLeft += overflowRight;
  }
}

/**
 * Course/chapter rail.
 *
 * Desktop: expandable tree (course row selects "全部章节", chevron toggles).
 * Phone: the same data as a two-level chip picker (courses + chapters of the
 * active course). Both are kept in sync from the same selection state.
 */
export function CourseSidebar({
  courses,
  selection,
  expandedCourseIds,
  loading,
  failed = false,
  notebookCount,
  notebookActive,
  onSelect,
  onToggleExpand,
  onOpenNotebook,
}: CourseSidebarProps) {
  const activeCourse = selection
    ? (courses.find((course) => course.id === selection.courseId) ?? null)
    : null;
  const allSelected = !notebookActive && Boolean(activeCourse) && selection?.chapterId === null;

  const emptyText = failed ? "课程加载失败" : "暂无课程";

  const courseChipsRef = useRef<HTMLDivElement | null>(null);
  const chapterChipsRef = useRef<HTMLDivElement | null>(null);

  // Restored/selected chapter must be visible in the phone chip rows. Runs
  // after layout so the chips are already rendered.
  useLayoutEffect(() => {
    revealActiveChip(courseChipsRef.current);
    revealActiveChip(chapterChipsRef.current);
  }, [
    selection?.courseId,
    selection?.chapterId,
    activeCourse?.id,
    activeCourse?.chapters.length,
    loading,
    notebookActive,
  ]);

  return (
    <aside className="sidebar" aria-label="课程">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <BookmarkIcon />
        </span>
        <div className="brand-text">
          <h1 className="brand-title">期末复习</h1>
          <p className="brand-sub">Flashcards</p>
        </div>
      </div>

      <button
        type="button"
        className={`notebook-entry${notebookActive ? " is-active" : ""}`}
        aria-current={notebookActive ? "true" : undefined}
        aria-label={`错题本，${notebookCount} 道题`}
        onClick={(event) => {
          blurAfterPointerActivation(event);
          onOpenNotebook();
        }}
      >
        <span className="notebook-entry-icon" aria-hidden="true">
          <MistakeBookIcon />
        </span>
        <span className="notebook-entry-label">错题本</span>
        <span className={`notebook-count${notebookCount === 0 ? " is-zero" : ""}`}>
          {notebookCount}
        </span>
      </button>

      <div className="sidebar-head">
        <h2>课程</h2>
        <span className="sidebar-count">{loading ? "…" : failed ? "—" : `${courses.length} 门`}</span>
      </div>

      <nav className="sidebar-nav" aria-label="课程与章节">
        {loading ? (
          <SidebarListSkeleton />
        ) : courses.length === 0 ? (
          <p className="course-list-empty">{emptyText}</p>
        ) : (
          <ul className="course-tree">
            {courses.map((course) => {
              const isActiveCourse = !notebookActive && selection?.courseId === course.id;
              const isAllSelected = isActiveCourse && selection?.chapterId === null;
              const expanded = expandedCourseIds.has(course.id);
              const hasChapters = course.chapters.length > 0;
              const chapterListId = `course-chapters-${course.id}`;
              const exam = examLabel(course);
              return (
                <li
                  key={course.id}
                  className={`course-node${isActiveCourse ? " is-active" : ""}${
                    isAllSelected ? " is-all-selected" : ""
                  }`}
                >
                  <div className="course-row">
                    <button
                      type="button"
                      className="course-select"
                      aria-current={isAllSelected ? "true" : undefined}
                      aria-label={`${course.title}，${ALL_CHAPTERS_LABEL}，${course.questionCount} 题，${course.chapterCount} 章`}
                      onClick={(event) => {
                        blurAfterPointerActivation(event);
                        onSelect({ courseId: course.id, chapterId: null });
                      }}
                    >
                      <span className="course-title">{course.title}</span>
                      <span className="course-meta">
                        <span>{course.questionCount} 题</span>
                        <span className="course-meta-sep" aria-hidden="true">
                          ·
                        </span>
                        <span>{course.chapterCount} 章</span>
                        {exam ? (
                          <>
                            <span className="course-meta-sep" aria-hidden="true">
                              ·
                            </span>
                            <span className="course-meta-date">{exam}</span>
                          </>
                        ) : null}
                      </span>
                    </button>
                    {hasChapters ? (
                      <button
                        type="button"
                        className="course-toggle"
                        aria-expanded={expanded}
                        aria-controls={chapterListId}
                        aria-label={`${expanded ? "收起" : "展开"}「${course.title}」的章节`}
                        onClick={(event) => {
                          blurAfterPointerActivation(event);
                          onToggleExpand(course.id);
                        }}
                      >
                        <ChevronIcon />
                      </button>
                    ) : null}
                  </div>

                  {hasChapters && expanded ? (
                    <ul className="chapter-list" id={chapterListId} aria-label={`${course.title}的章节`}>
                      <li>
                        <button
                          type="button"
                          className={`chapter-item chapter-item--all${
                            isAllSelected ? " is-selected" : ""
                          }`}
                          aria-current={isAllSelected ? "true" : undefined}
                          aria-label={`${ALL_CHAPTERS_LABEL}，共 ${course.questionCount} 题`}
                          onClick={(event) => {
                            blurAfterPointerActivation(event);
                            onSelect({ courseId: course.id, chapterId: null });
                          }}
                        >
                          <span className="chapter-title">{ALL_CHAPTERS_LABEL}</span>
                          <span className="chapter-count">{course.questionCount}</span>
                        </button>
                      </li>
                      {course.chapters.map((chapter) => {
                        const chapterSelected = isActiveCourse && selection?.chapterId === chapter.id;
                        return (
                          <li key={chapter.id}>
                            <button
                              type="button"
                              className={`chapter-item${chapterSelected ? " is-selected" : ""}`}
                              aria-current={chapterSelected ? "true" : undefined}
                              aria-label={`${chapter.title}，${chapter.questionCount} 题`}
                              title={chapter.title}
                              onClick={(event) => {
                                blurAfterPointerActivation(event);
                                onSelect({ courseId: course.id, chapterId: chapter.id });
                              }}
                            >
                              <span className="chapter-title">{chapter.title}</span>
                              <span className="chapter-count">{chapter.questionCount}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <p className="sidebar-foot">本地题库 · data/courses</p>

      <div className="mobile-nav">
        {loading ? (
          <SidebarListSkeleton />
        ) : courses.length === 0 ? (
          <p className="course-list-empty">{emptyText}</p>
        ) : (
          <>
            <div
              className="mobile-chips"
              role="group"
              aria-label="课程与错题本"
              ref={courseChipsRef}
            >
              <button
                type="button"
                className={`chip chip--notebook${notebookActive ? " is-active" : ""}`}
                aria-current={notebookActive ? "true" : undefined}
                aria-label={`错题本，${notebookCount} 道题`}
                onClick={(event) => {
                  blurAfterPointerActivation(event);
                  onOpenNotebook();
                }}
              >
                <span className="chip-notebook-icon" aria-hidden="true">
                  <MistakeBookIcon />
                </span>
                错题本
                <span className="chip-count notebook-chip-count">{notebookCount}</span>
              </button>
              {courses.map((course) => {
                const isActiveCourse = !notebookActive && selection?.courseId === course.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    className={`chip chip--course${isActiveCourse ? " is-active" : ""}`}
                    aria-current={isActiveCourse ? "true" : undefined}
                    aria-label={`${course.title}，${ALL_CHAPTERS_LABEL}，${course.questionCount} 题，${course.chapterCount} 章`}
                    onClick={(event) => {
                      blurAfterPointerActivation(event);
                      onSelect({ courseId: course.id, chapterId: null });
                    }}
                  >
                    {course.title}
                  </button>
                );
              })}
            </div>

            {!notebookActive && activeCourse && activeCourse.chapters.length > 0 ? (
              <div
                className="mobile-chips mobile-chips--chapters"
                role="group"
                aria-label={`${activeCourse.title}的章节`}
                ref={chapterChipsRef}
              >
                <button
                  type="button"
                  className={`chip chip--chapter${allSelected ? " is-active" : ""}`}
                  aria-current={allSelected ? "true" : undefined}
                  aria-label={`${ALL_CHAPTERS_LABEL}，共 ${activeCourse.questionCount} 题`}
                  onClick={(event) => {
                    blurAfterPointerActivation(event);
                    onSelect({ courseId: activeCourse.id, chapterId: null });
                  }}
                >
                  {ALL_CHAPTERS_LABEL}
                </button>
                {activeCourse.chapters.map((chapter) => {
                  const chapterSelected = selection?.chapterId === chapter.id;
                  return (
                    <button
                      key={chapter.id}
                      type="button"
                      className={`chip chip--chapter${chapterSelected ? " is-active" : ""}`}
                      aria-current={chapterSelected ? "true" : undefined}
                      aria-label={`${chapter.title}，${chapter.questionCount} 题`}
                      title={chapter.title}
                      onClick={(event) => {
                        blurAfterPointerActivation(event);
                        onSelect({ courseId: activeCourse.id, chapterId: chapter.id });
                      }}
                    >
                      {chapter.title}
                      <span className="chip-count">{chapter.questionCount}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </div>
    </aside>
  );
}
