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
import { useCourseQuestions } from "./hooks/useCourseQuestions";
import { useCourses } from "./hooks/useCourses";
import { useQuizShortcuts } from "./hooks/useQuizShortcuts";
import { clampIndex, toggleSelection } from "./model/quiz";
import { getBrowserStorage, readLastCourseId, writeLastCourseId } from "./model/storage";

/** Root screen: course rail + one focused flashcard. */
export function App() {
  const courses = useCourses();
  const [activeCourseId, setActiveCourseId] = useState<string | null>(() =>
    readLastCourseId(getBrowserStorage()),
  );
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [answerVisible, setAnswerVisible] = useState(false);

  const courseList = courses.data?.courses ?? [];
  const warnings = courses.data?.warnings ?? [];
  const activeCourse = courseList.find((course) => course.id === activeCourseId) ?? null;

  const questions = useCourseQuestions(activeCourseId);
  // Ignore data from a previous course for the one render before the hook resets.
  const questionsData =
    questions.data && questions.data.course.id === activeCourseId ? questions.data : null;
  const questionsForCourse = questionsData?.questions ?? [];
  const total = questionsForCourse.length;
  const currentQuestion =
    total > 0 ? (questionsForCourse[clampIndex(questionIndex, total)] ?? null) : null;

  const resetCardState = useCallback(() => {
    setSelectedKeys([]);
    setRevealed(false);
    setAnswerVisible(false);
  }, []);

  // Pick a valid course once the list is available (restores the last visit).
  useEffect(() => {
    if (courses.status !== "success") return;
    const list = courses.data?.courses ?? [];
    setActiveCourseId((current) =>
      current && list.some((course) => course.id === current) ? current : (list[0]?.id ?? null),
    );
  }, [courses.status, courses.data]);

  // Remember the last opened course.
  useEffect(() => {
    if (activeCourseId) writeLastCourseId(getBrowserStorage(), activeCourseId);
  }, [activeCourseId]);

  useEffect(() => {
    document.title = activeCourse
      ? `${activeCourse.title} · 期末复习闪卡`
      : "期末复习 · 闪卡";
  }, [activeCourse]);

  // New course or refreshed question set: start again from the first card.
  useEffect(() => {
    setQuestionIndex(0);
    resetCardState();
  }, [activeCourseId, questionsData, resetCardState]);

  useEffect(() => {
    setQuestionIndex((current) => clampIndex(current, total));
  }, [total]);

  // Changing card / course starts a fresh view, even after reading a long answer.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [activeCourseId, questionIndex]);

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

  const handleSelect = useCallback(
    (key: string) => {
      if (!currentQuestion || revealed) return;
      setSelectedKeys((selected) => toggleSelection(currentQuestion, selected, key));
    },
    [currentQuestion, revealed],
  );

  const handleSelectIndex = useCallback(
    (index: number) => {
      const option = currentQuestion?.options[index];
      if (option) handleSelect(option.key);
    },
    [currentQuestion, handleSelect],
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
  const awaitingActiveCourse =
    courses.status === "success" && courseList.length > 0 && activeCourseId === null;
  const questionsPending =
    Boolean(activeCourseId) &&
    (questions.status === "loading" ||
      (questions.status === "success" && questionsData === null));
  const questionsFailed = questions.status === "error" && Boolean(activeCourseId);
  const noQuestions = !questionsPending && !questionsFailed && total === 0 && questionsData !== null;
  const showQuiz = currentQuestion !== null && !questionsFailed;
  const busy = coursesLoading || awaitingActiveCourse || questionsPending;

  const noCoursesAction = (
    <button type="button" className="btn-secondary" onClick={courses.retry}>
      重新加载
    </button>
  );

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
  } else if (coursesLoading || awaitingActiveCourse) {
    content = <FlashcardSkeleton />;
  } else if (noCourses) {
    content = (
      <EmptyState
        title="还没有课程"
        description="在 data/courses 下新建课程目录，放入 course.json 与 questions.json，即可开始复习。"
        codeLines={["data/courses/<course-id>/course.json", "data/courses/<course-id>/questions.json"]}
        hint="可以运行 npm run new:course 生成课程模板；保存后刷新页面即可生效。"
        action={noCoursesAction}
      />
    );
  } else if (questionsFailed) {
    content = (
      <ErrorState
        title="题目加载失败"
        message={questions.error ?? "加载题目时出现未知错误，请稍后重试。"}
        hint={`请确认课程「${activeCourse?.title ?? activeCourseId ?? ""}」的题库文件完整，然后重试。`}
        onRetry={questions.retry}
      />
    );
  } else if (questionsPending) {
    content = <FlashcardSkeleton />;
  } else if (noQuestions) {
    content = (
      <EmptyState
        title="本课程还没有题目"
        description={`「${activeCourse?.title ?? "当前课程"}」暂时没有可复习的题目。`}
        codeLines={[`data/courses/${activeCourseId ?? "<course-id>"}/questions.json`]}
        hint="添加题目后刷新页面即可看到。"
        action={
          <button type="button" className="btn-secondary" onClick={questions.retry}>
            重新加载
          </button>
        }
      />
    );
  } else if (showQuiz && currentQuestion) {
    content = (
      <section className="quiz-stage" aria-labelledby="question-stem">
        <QuizHead question={currentQuestion} index={questionIndex} total={total} />
        <Flashcard
          key={`${activeCourseId ?? "course"}:${currentQuestion.id}:${questionIndex}`}
          question={currentQuestion}
          selectedKeys={selectedKeys}
          revealed={revealed}
          answerVisible={answerVisible}
          onSelect={handleSelect}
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
        activeCourseId={activeCourseId}
        loading={coursesLoading}
        failed={coursesFailed}
        onSelect={setActiveCourseId}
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
