import { useCallback, useEffect, useState, type ReactNode } from "react";
import { CourseSidebar } from "./components/CourseSidebar";
import { EmptyState } from "./components/EmptyState";
import { ErrorState } from "./components/ErrorState";
import { Flashcard } from "./components/Flashcard";
import { FlashcardSkeleton } from "./components/LoadingSkeleton";
import { QuestionNavigator } from "./components/QuestionNavigator";
import { QuizHead } from "./components/QuizHead";
import { ShortcutHint } from "./components/ShortcutHint";
import { WarningBanner } from "./components/WarningBanner";
import { useCourses } from "./hooks/useCourses";
import { useQuestionBank } from "./hooks/useQuestionBank";
import { useQuizShortcuts } from "./hooks/useQuizShortcuts";
import { clampIndex, toggleSelection } from "./model/quiz";
import {
  findChapter,
  findCourse,
  formatScopeLabel,
  isSelectionValid,
  resolveSelection,
  selectionKey,
  type QuestionSelection,
} from "./model/selection";
import { getBrowserStorage, readStoredSelection, writeStoredSelection } from "./model/storage";

/** Root screen: course/chapter rail + one focused flashcard. */
export function App() {
  const courses = useCourses();
  const [selection, setSelection] = useState<QuestionSelection | null>(() =>
    readStoredSelection(getBrowserStorage()),
  );
  const [expandedCourseIds, setExpandedCourseIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [answerVisible, setAnswerVisible] = useState(false);

  const courseList = courses.data?.courses ?? [];
  const warnings = courses.data?.warnings ?? [];
  const coursesReady = courses.status === "success";

  // Only hand a selection to the question loader once the course list is
  // loaded *and* the remembered course/chapter still exists. A stale
  // localStorage chapter must never trigger a request of its own (one 404);
  // resolveSelection below falls back to the first valid chapter first.
  const selectionValid = coursesReady && selection !== null && isSelectionValid(selection, courseList);
  const effectiveSelection = selectionValid ? selection : null;

  const activeCourse = findCourse(courseList, effectiveSelection?.courseId ?? null);
  const activeChapter = findChapter(activeCourse, effectiveSelection?.chapterId ?? null);
  const scopeLabel = formatScopeLabel(activeChapter);

  const bank = useQuestionBank(effectiveSelection);
  const currentKey = selectionKey(effectiveSelection);
  // Ignore payloads that belong to a previous selection for one render.
  const bankData = bank.data && bank.data.selectionKey === currentKey ? bank.data : null;
  const questionsForView = bankData?.questions ?? [];
  const total = questionsForView.length;
  const currentQuestion =
    total > 0 ? (questionsForView[clampIndex(questionIndex, total)] ?? null) : null;

  const resetCardState = useCallback(() => {
    setSelectedKeys([]);
    setRevealed(false);
    setAnswerVisible(false);
  }, []);

  // Once the course list is available: restore the remembered selection or fall
  // back to the first course's first chapter; drop expansion state of courses
  // that no longer exist.
  useEffect(() => {
    if (courses.status !== "success") return;
    const list = courses.data?.courses ?? [];
    setSelection((current) => resolveSelection(current, list));
    setExpandedCourseIds((previous) => {
      const known = new Set(list.map((course) => course.id));
      const next = new Set([...previous].filter((courseId) => known.has(courseId)));
      return next.size === previous.size ? previous : next;
    });
  }, [courses.status, courses.data]);

  // Remember the selection and keep its course expanded (other courses can stay
  // expanded too; collapsing is controlled by the chevron).
  useEffect(() => {
    if (!selection) return;
    writeStoredSelection(getBrowserStorage(), selection);
    setExpandedCourseIds((previous) => {
      if (previous.has(selection.courseId)) return previous;
      const next = new Set(previous);
      next.add(selection.courseId);
      return next;
    });
  }, [selection]);

  useEffect(() => {
    document.title = activeCourse
      ? `${activeCourse.title}${activeChapter ? ` · ${activeChapter.title}` : " · 全部章节"} · 期末复习闪卡`
      : "期末复习 · 闪卡";
  }, [activeCourse, activeChapter]);

  // New course/chapter or refreshed question set: start again from the first card.
  useEffect(() => {
    setQuestionIndex(0);
    resetCardState();
  }, [currentKey, bankData, resetCardState]);

  useEffect(() => {
    setQuestionIndex((current) => clampIndex(current, total));
  }, [total]);

  // Changing card/course starts a fresh view, even after reading a long answer.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [currentKey, questionIndex]);

  const handleSelectionChange = useCallback((next: QuestionSelection) => {
    setSelection(next);
  }, []);

  const handleToggleExpand = useCallback((courseId: string) => {
    setExpandedCourseIds((previous) => {
      const next = new Set(previous);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  }, []);

  const goToIndex = useCallback(
    (next: number) => {
      if (total <= 0) return;
      const target = clampIndex(next, total);
      if (target === questionIndex) return;
      setQuestionIndex(target);
      resetCardState();
    },
    [questionIndex, total, resetCardState],
  );

  const handlePrev = useCallback(() => goToIndex(questionIndex - 1), [goToIndex, questionIndex]);
  const handleNext = useCallback(() => goToIndex(questionIndex + 1), [goToIndex, questionIndex]);

  const handleOptionKey = useCallback(
    (key: string) => {
      if (!currentQuestion || revealed) return;
      setSelectedKeys((selected) => toggleSelection(currentQuestion, selected, key));
    },
    [currentQuestion, revealed],
  );

  const handleSelectIndex = useCallback(
    (index: number) => {
      const option = currentQuestion?.options[index];
      if (option) handleOptionKey(option.key);
    },
    [currentQuestion, handleOptionKey],
  );

  const handleToggleAnswer = useCallback(() => {
    if (!currentQuestion) return;
    if (!revealed) {
      setRevealed(true);
      setAnswerVisible(true);
      return;
    }
    setAnswerVisible((visible) => !visible);
  }, [currentQuestion, revealed]);

  useQuizShortcuts(
    {
      onPrev: handlePrev,
      onNext: handleNext,
      onSelectIndex: handleSelectIndex,
      onToggleAnswer: handleToggleAnswer,
    },
    currentQuestion?.options.length ?? 0,
    currentQuestion !== null,
  );

  const coursesLoading = courses.status === "loading";
  const coursesFailed = courses.status === "error";
  const noCourses = courses.status === "success" && courseList.length === 0;
  const awaitingSelection = coursesReady && courseList.length > 0 && !selectionValid;
  const questionsPending =
    effectiveSelection !== null &&
    (bank.status === "loading" || (bank.status === "success" && bankData === null));
  const questionsFailed = bank.status === "error" && effectiveSelection !== null;
  const noQuestions =
    !questionsPending &&
    !questionsFailed &&
    effectiveSelection !== null &&
    bankData !== null &&
    total === 0;
  const showQuiz = currentQuestion !== null && !questionsFailed;
  const busy = coursesLoading || awaitingSelection || questionsPending;

  const retryCourses = (
    <button type="button" className="btn-secondary" onClick={courses.retry}>
      重新加载
    </button>
  );
  const retryQuestions = (
    <button type="button" className="btn-secondary" onClick={bank.retry}>
      重新加载
    </button>
  );

  const noChapters = Boolean(activeCourse) && (activeCourse?.chapters.length ?? 0) === 0;

  let content: ReactNode = null;
  if (coursesFailed) {
    content = (
      <ErrorState
        title="课程列表加载失败"
        message={courses.error ?? "加载课程时出现未知错误，请稍后重试。"}
        hint="请确认本地后端已启动（默认端口 4317），然后重试。"
        onRetry={courses.retry}
      />
    );
  } else if (coursesLoading || awaitingSelection) {
    content = <FlashcardSkeleton />;
  } else if (noCourses) {
    content = (
      <EmptyState
        title="还没有课程"
        description="在 data/courses 下新建课程目录，再按章节添加题库即可开始复习。"
        codeLines={[
          "data/courses/<course-id>/course.json",
          "data/courses/<course-id>/chapters/<chapter-id>.json",
        ]}
        hint="可以运行 npm run new:course 生成课程模板、npm run new:chapter 生成章节模板；保存后刷新页面即可生效。"
        action={retryCourses}
      />
    );
  } else if (questionsFailed) {
    content = (
      <ErrorState
        title="题目加载失败"
        message={bank.error ?? "加载题目时出现未知错误，请稍后重试。"}
        hint={`请确认「${
          activeChapter ? `${activeCourse?.title ?? ""} / ${activeChapter.title}` : activeCourse?.title ?? "当前课程"
        }」的题库文件完整，然后重试。`}
        onRetry={bank.retry}
      />
    );
  } else if (questionsPending) {
    content = <FlashcardSkeleton />;
  } else if (noQuestions) {
    if (noChapters && activeCourse) {
      content = (
        <EmptyState
          title="本课程还没有章节"
          description={`「${activeCourse.title}」还没有可复习的章节。`}
          codeLines={[`data/courses/${activeCourse.id}/chapters/<chapter-id>.json`]}
          hint="可以运行 npm run new:chapter 生成章节模板；保存后刷新页面即可生效。"
          action={retryCourses}
        />
      );
    } else if (activeChapter && activeCourse) {
      content = (
        <EmptyState
          title="本章节还没有题目"
          description={`「${activeChapter.title}」暂时没有可复习的题目。`}
          codeLines={[`data/courses/${activeCourse.id}/chapters/${activeChapter.id}.json`]}
          hint="添加题目后刷新页面即可看到。"
          action={retryQuestions}
        />
      );
    } else if (activeCourse) {
      content = (
        <EmptyState
          title="本课程还没有题目"
          description={`「${activeCourse.title}」的全部章节暂时都没有可复习的题目。`}
          codeLines={[`data/courses/${activeCourse.id}/chapters/`]}
          hint="添加题目后刷新页面即可看到。"
          action={retryQuestions}
        />
      );
    }
  } else if (showQuiz && currentQuestion) {
    content = (
      <section className="quiz-stage" aria-labelledby="question-stem">
        <QuizHead
          question={currentQuestion}
          index={questionIndex}
          total={total}
          scopeLabel={scopeLabel}
        />
        <Flashcard
          key={`${currentKey ?? "course"}:${currentQuestion.id}:${questionIndex}`}
          question={currentQuestion}
          selectedKeys={selectedKeys}
          revealed={revealed}
          answerVisible={answerVisible}
          onSelect={handleOptionKey}
          onToggleAnswer={handleToggleAnswer}
          onReset={resetCardState}
        />
        <QuestionNavigator
          index={questionIndex}
          total={total}
          onPrev={handlePrev}
          onNext={handleNext}
        />
      </section>
    );
  }

  return (
    <div className="app">
      <CourseSidebar
        courses={courseList}
        selection={effectiveSelection}
        expandedCourseIds={expandedCourseIds}
        loading={coursesLoading}
        failed={coursesFailed}
        onSelect={handleSelectionChange}
        onToggleExpand={handleToggleExpand}
      />

      <main className="main" aria-busy={busy}>
        <div className="main-inner">
          {!coursesFailed ? <WarningBanner warnings={warnings} /> : null}
          {busy ? (
            <p className="sr-only" role="status">
              正在加载…
            </p>
          ) : null}
          {content}
          {showQuiz ? <ShortcutHint /> : null}
        </div>
      </main>
    </div>
  );
}
