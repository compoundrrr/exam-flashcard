import type { CourseSummary } from "@shared/contract";
import { formatExamDate } from "../model/quiz";
import { blurAfterPointerActivation } from "../lib/interaction";
import { BookmarkIcon } from "./icons";
import { SidebarListSkeleton } from "./LoadingSkeleton";

interface CourseSidebarProps {
  courses: CourseSummary[];
  activeCourseId: string | null;
  loading: boolean;
  failed?: boolean;
  onSelect: (courseId: string) => void;
}

/** Fixed course rail on desktop, sticky horizontal picker on small screens. */
export function CourseSidebar({
  courses,
  activeCourseId,
  loading,
  failed = false,
  onSelect,
}: CourseSidebarProps) {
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

      <div className="sidebar-head">
        <h2>课程</h2>
        <span className="sidebar-count">{loading ? "…" : failed ? "—" : `${courses.length} 门`}</span>
      </div>

      <nav className="sidebar-nav" aria-label="课程列表">
        {loading ? (
          <SidebarListSkeleton />
        ) : courses.length === 0 ? (
          <p className="course-list-empty">{failed ? "课程加载失败" : "暂无课程"}</p>
        ) : (
          <ul className="course-list">
            {courses.map((course) => {
              const active = course.id === activeCourseId;
              const exam = course.examDate ? formatExamDate(course.examDate) : null;
              return (
                <li key={course.id}>
                  <button
                    type="button"
                    className="course-item"
                    aria-current={active ? "true" : undefined}
                    onClick={(event) => {
                      blurAfterPointerActivation(event);
                      onSelect(course.id);
                    }}
                  >
                    <span className="course-title">{course.title}</span>
                    <span className="course-meta">
                      <span>{course.questionCount} 题</span>
                      {exam ? (
                        <>
                          <span className="course-meta-sep" aria-hidden="true">
                            ·
                          </span>
                          <span className="course-meta-date">{exam}考试</span>
                        </>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </nav>

      <p className="sidebar-foot">本地题库 · data/courses</p>
    </aside>
  );
}
