import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CourseSidebar } from "./components/CourseSidebar";
import { EmptyState } from "./components/EmptyState";
import { ErrorState } from "./components/ErrorState";
import { Flashcard, type NotebookNotice } from "./components/Flashcard";
import { FlashcardSkeleton } from "./components/LoadingSkeleton";
import { QuestionNavigator } from "./components/QuestionNavigator";
import { QuizHead } from "./components/QuizHead";
import { ShortcutHint } from "./components/ShortcutHint";
import { WarningBanner } from "./components/WarningBanner";
import { useCourses } from "./hooks/useCourses";
import { useMistakeBank } from "./hooks/useMistakeBank";
import { useMistakeNotebook } from "./hooks/useMistakeNotebook";
import { useQuestionBank } from "./hooks/useQuestionBank";
import { useQuizShortcuts } from "./hooks/useQuizShortcuts";
import { clampIndex, getVerdict, toggleSelection } from "./model/quiz";
import { mistakeKey, type MistakeEntry } from "./model/mistakes";
import { buildBankReviewItems, reviewItemSourceLabel, type ReviewItem } from "./model/review";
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

const NOTEBOOK_VIEW_KEY = "notebook";
const EMPTY_MISTAKE_ENTRIES: readonly MistakeEntry[] = [];

type View = "bank" | "notebook";
type NotebookNoticeState = { tone: "added" | "removed"; key: string };

/** Root screen: course/chapter rail + mistake notebook + one focused flashcard. */
export function App() {
  const courses = useCourses();
  const notebook = useMistakeNotebook();
  const [view, setView] = useState<View>("bank");
  const [selection, setSelection] = useState<QuestionSelection | null>(() =>
    readStoredSelection(getBrowserStorage()),
  );
  const [expandedCourseIds, setExpandedCourseIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  /** Snapshot used while the notebook view is open; removals are applied on navigation. */
  const [notebookSessionEntries, setNotebookSessionEntries] =
    useState<readonly MistakeEntry[]>(EMPTY_MISTAKE_ENTRIES);
  const [removedRefKeys, setRemovedRefKeys] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [notebookNotice, setNotebookNotice] = useState<NotebookNoticeState | null>(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [answerVisible, setAnswerVisible] = useState(false);

  const notebookActive = view === "notebook";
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

  const bank = useQuestionBank(notebookActive ? null : effectiveSelection);
  const currentKey = notebookActive ? NOTEBOOK_VIEW_KEY : selectionKey(effectiveSelection);
  // Ignore payloads that belong to a previous selection for one render.
  const bankData = !notebookActive && bank.data && bank.data.selectionKey === currentKey
    ? bank.data
    : null;
  const bankItems = useMemo(
    () => (bankData ? buildBankReviewItems(bankData.questions, bankData.course) : []),
    [bankData],
  );

  const mistakeBank = useMistakeBank(
    notebookActive ? notebookSessionEntries : EMPTY_MISTAKE_ENTRIES,
    notebookActive && coursesReady ? courseList : null,
  );
  const reviewItems: ReviewItem[] = notebookActive ? mistakeBank.items : bankItems;
  const total = reviewItems.length;
  const currentIndex = clampIndex(questionIndex, total);
  const currentItem = total > 0 ? (reviewItems[currentIndex] ?? null) : null;
  const currentQuestion = currentItem?.question ?? null;
  const scopeLabel =
    notebookActive && currentItem
      ? reviewItemSourceLabel(currentItem)
      : formatScopeLabel(activeChapter);
  const currentNotice: NotebookNotice | null =
    notebookNotice && currentItem && notebookNotice.key === mistakeKey(currentItem.ref)
      ? {
          tone: notebookNotice.tone,
          message: notebookNotice.tone === "removed" ? "已从错题本移除" : "已加入错题本",
        }
      : null;

  const resetCardState = useCallback(() => {
    setSelectedKeys([]);
    setRevealed(false);
    setAnswerVisible(false);
    setNotebookNotice(null);
  }, []);

  const notebookInitializedRef = useRef(false);
  const prunedStaleSignatureRef = useRef("");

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

  // Initialize (or re-initialize) the notebook session snapshot when the view
  // opens or after a retry of a failed storage read.
  useEffect(() => {
    if (!notebookActive) {
      notebookInitializedRef.current = false;
      return;
    }
    if (notebookInitializedRef.current || notebook.status !== "ready") return;
    notebookInitializedRef.current = true;
    setNotebookSessionEntries(notebook.entries);
    setRemovedRefKeys(new Set());
    setQuestionIndex(0);
    resetCardState();
  }, [notebookActive, notebook.status, notebook.entries, resetCardState]);

  // Auto-prune notebook refs whose course/chapter/question no longer exists.
  // `staleEntries` is only populated by useMistakeBank after a *successful*
  // chapter load, so a network error can never delete valid entries. The
  // signature guard makes this run at most once per stale set.
  const staleNotebookEntries = notebookActive && mistakeBank.status === "success"
    ? mistakeBank.staleEntries
    : EMPTY_MISTAKE_ENTRIES;
  const staleNotebookSignature = staleNotebookEntries.map((entry) => mistakeKey(entry)).join("|");

  useEffect(() => {
    if (!notebookActive) {
      prunedStaleSignatureRef.current = "";
      return;
    }
    if (mistakeBank.status !== "success") return;
    if (staleNotebookEntries.length === 0) {
      prunedStaleSignatureRef.current = "";
      return;
    }
    if (prunedStaleSignatureRef.current === staleNotebookSignature) return;
    prunedStaleSignatureRef.current = staleNotebookSignature;

    const staleKeys = new Set(staleNotebookEntries.map((entry) => mistakeKey(entry)));
    notebook.removeEntries(staleNotebookEntries);
    setNotebookSessionEntries((previous) =>
      previous.filter((entry) => !staleKeys.has(mistakeKey(entry))),
    );
  }, [
    notebookActive,
    mistakeBank.status,
    staleNotebookEntries,
    staleNotebookSignature,
    notebook.removeEntries,
  ]);

  useEffect(() => {
    document.title = notebookActive
      ? "错题本 · 期末复习闪卡"
      : activeCourse
        ? `${activeCourse.title}${activeChapter ? ` · ${activeChapter.title}` : " · 全部章节"} · 期末复习闪卡`
        : "期末复习 · 闪卡";
  }, [notebookActive, activeCourse, activeChapter]);

  // New view/course/chapter or refreshed question set: start again from card 1.
  useEffect(() => {
    setQuestionIndex(0);
    resetCardState();
  }, [currentKey, bankData, notebookActive, resetCardState]);

  useEffect(() => {
    setQuestionIndex((current) => clampIndex(current, total));
  }, [total]);

  // Changing card/view starts a fresh reading position.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [currentKey, questionIndex, notebookActive]);

  const handleSelectionChange = useCallback((next: QuestionSelection) => {
    setView("bank");
    setSelection(next);
    setNotebookNotice(null);
  }, []);

  const handleOpenNotebook = useCallback(() => {
    setView("notebook");
    if (notebook.status === "ready") {
      notebookInitializedRef.current = true;
      setNotebookSessionEntries(notebook.entries);
    } else {
      notebookInitializedRef.current = false;
      setNotebookSessionEntries(EMPTY_MISTAKE_ENTRIES);
    }
    setRemovedRefKeys(new Set());
    setQuestionIndex(0);
    resetCardState();
  }, [notebook.status, notebook.entries, resetCardState]);

  const handleBackToBank = useCallback(() => {
    setView("bank");
    setQuestionIndex(0);
    resetCardState();
  }, [resetCardState]);

  const handleToggleExpand = useCallback((courseId: string) => {
    setExpandedCourseIds((previous) => {
      const next = new Set(previous);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  }, []);

  const navigateBank = useCallback(
    (delta: number) => {
      if (total <= 0) return;
      const target = clampIndex(questionIndex + delta, total);
      if (target === questionIndex) return;
      setQuestionIndex(target);
      resetCardState();
    },
    [questionIndex, total, resetCardState],
  );

  /**
   * Notebook navigation also flushes any cards removed during this session:
   * the removed card stays on screen until the user navigates, then the list
   * is filtered and the target item's new index is used.
   */
  const navigateNotebook = useCallback(
    (delta: number) => {
      if (removedRefKeys.size === 0) {
        if (total <= 0) return;
        const target = clampIndex(questionIndex + delta, total);
        if (target === questionIndex) return;
        setQuestionIndex(target);
        resetCardState();
        return;
      }

      let targetOriginal: number | null = null;
      for (
        let cursor = questionIndex + delta;
        cursor >= 0 && cursor < reviewItems.length;
        cursor += delta
      ) {
        const item = reviewItems[cursor];
        if (item && !removedRefKeys.has(mistakeKey(item.ref))) {
          targetOriginal = cursor;
          break;
        }
      }

      const keptEntries = notebookSessionEntries.filter(
        (entry) => !removedRefKeys.has(mistakeKey(entry)),
      );
      const visibleItems = reviewItems.filter(
        (item) => !removedRefKeys.has(mistakeKey(item.ref)),
      );

      setNotebookSessionEntries(keptEntries);
      setRemovedRefKeys(new Set());

      if (targetOriginal === null) {
        setQuestionIndex(0);
      } else {
        const targetItem = reviewItems[targetOriginal];
        const targetRefKey = targetItem ? mistakeKey(targetItem.ref) : "";
        const nextIndex = visibleItems.findIndex(
          (item) => mistakeKey(item.ref) === targetRefKey,
        );
        setQuestionIndex(nextIndex >= 0 ? nextIndex : 0);
      }
      resetCardState();
    },
    [
      questionIndex,
      total,
      removedRefKeys,
      reviewItems,
      notebookSessionEntries,
      resetCardState,
    ],
  );

  const handlePrev = useCallback(() => {
    if (notebookActive) navigateNotebook(-1);
    else navigateBank(-1);
  }, [notebookActive, navigateNotebook, navigateBank]);

  const handleNext = useCallback(() => {
    if (notebookActive) navigateNotebook(1);
    else navigateBank(1);
  }, [notebookActive, navigateNotebook, navigateBank]);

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
    if (!currentQuestion || !currentItem) return;
    if (!revealed) {
      setRevealed(true);
      setAnswerVisible(true);
      if (selectedKeys.length === 0) {
        setNotebookNotice(null);
        return;
      }
      const verdict = getVerdict(currentQuestion, selectedKeys);
      const outcome = notebook.recordAnswer(currentItem.ref, verdict);
      const key = mistakeKey(currentItem.ref);
      if (outcome === "unchanged") {
        setNotebookNotice(null);
        return;
      }
      setNotebookNotice({ tone: outcome === "removed" ? "removed" : "added", key });
      if (outcome === "removed") {
        if (notebookActive) {
          setRemovedRefKeys((previous) => {
            const next = new Set(previous);
            next.add(key);
            return next;
          });
        }
      } else if (removedRefKeys.has(key)) {
        // Re-answering a card that was just removed puts it back in the notebook.
        setRemovedRefKeys((previous) => {
          if (!previous.has(key)) return previous;
          const next = new Set(previous);
          next.delete(key);
          return next;
        });
      }
      return;
    }
    setAnswerVisible((visible) => !visible);
  }, [currentQuestion, currentItem, revealed, selectedKeys, notebook, notebookActive, removedRefKeys]);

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
  const bankPending =
    !notebookActive &&
    effectiveSelection !== null &&
    (bank.status === "loading" || (bank.status === "success" && bankData === null));
  const bankFailed = !notebookActive && bank.status === "error" && effectiveSelection !== null;
  const noQuestions =
    !notebookActive &&
    !bankPending &&
    !bankFailed &&
    effectiveSelection !== null &&
    bankData !== null &&
    total === 0;

  const notebookLoading =
    notebookActive &&
    (coursesLoading || notebook.status === "loading" || mistakeBank.status === "loading");
  const notebookError =
    notebookActive &&
    (notebook.status === "error" || (coursesReady && mistakeBank.status === "error"));
  const notebookEmpty =
    notebookActive && !notebookLoading && !notebookError && total === 0;
  const notebookHadStaleEntries =
    notebook.count > 0 || mistakeBank.skippedCount > 0 || notebookSessionEntries.length > 0;

  const showQuiz = currentQuestion !== null && !notebookError && !bankFailed;
  const busy =
    coursesLoading ||
    (notebookActive ? notebook.status === "loading" || mistakeBank.status === "loading" : awaitingSelection || bankPending);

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
  const goPractice = (
    <button type="button" className="btn-secondary" onClick={handleBackToBank}>
      去刷题
    </button>
  );

  const noChapters = Boolean(activeCourse) && (activeCourse?.chapters.length ?? 0) === 0;

  const quizContent =
    showQuiz && currentQuestion && currentItem ? (
      <section className="quiz-stage" aria-labelledby="question-stem">
        <QuizHead
          question={currentQuestion}
          index={currentIndex}
          total={total}
          scopeLabel={scopeLabel}
          notebook={notebookActive}
        />
        <Flashcard
          key={`${currentKey ?? "view"}:${mistakeKey(currentItem.ref)}:${currentIndex}`}
          question={currentQuestion}
          selectedKeys={selectedKeys}
          revealed={revealed}
          answerVisible={answerVisible}
          notice={currentNotice}
          onSelect={handleOptionKey}
          onToggleAnswer={handleToggleAnswer}
          onReset={resetCardState}
        />
        <QuestionNavigator
          index={currentIndex}
          total={total}
          onPrev={handlePrev}
          onNext={handleNext}
          pendingRemoval={notebookActive && removedRefKeys.size > 0}
        />
      </section>
    ) : null;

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
  } else if (notebookActive) {
    if (notebook.status === "error") {
      content = (
        <ErrorState
          title="错题本读取失败"
          message={notebook.error ?? "读取错题本时出现未知错误，请稍后重试。"}
          hint="错题本保存在浏览器本地存储中，检查存储权限后可以重试。"
          onRetry={notebook.retry}
        />
      );
    } else if (notebookLoading) {
      content = <FlashcardSkeleton />;
    } else if (mistakeBank.status === "error") {
      content = (
        <ErrorState
          title="错题本题目加载失败"
          message={mistakeBank.error ?? "加载错题本题目时出现未知错误，请稍后重试。"}
          hint="错题本会按章节从本地题库加载题目，请确认后端已启动后重试。"
          onRetry={mistakeBank.retry}
        />
      );
    } else if (notebookEmpty) {
      content = (
        <EmptyState
          title={notebookHadStaleEntries ? "错题本里暂时没有可复习的题目" : "错题本是空的"}
          description={
            notebookHadStaleEntries
              ? "错题本中的题目在当前题库中已不存在，已安全跳过。"
              : "在课程题目中选错并查看解答后，会自动收集到这里；做对后会自动移出。"
          }
          hint={
            notebookHadStaleEntries
              ? "题库更新后，失效的错题引用会被自动忽略。"
              : "先进入任意课程，在没把握的题目上查看解答即可。"
          }
          action={goPractice}
        />
      );
    } else {
      content = quizContent;
    }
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
  } else if (bankFailed) {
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
  } else if (bankPending) {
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
  } else {
    content = quizContent;
  }

  return (
    <div className="app">
      <CourseSidebar
        courses={courseList}
        selection={effectiveSelection}
        expandedCourseIds={expandedCourseIds}
        loading={coursesLoading}
        failed={coursesFailed}
        notebookCount={notebook.count}
        notebookActive={notebookActive}
        onSelect={handleSelectionChange}
        onToggleExpand={handleToggleExpand}
        onOpenNotebook={handleOpenNotebook}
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
