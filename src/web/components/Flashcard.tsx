import type { Question } from "@shared/contract";
import { blurAfterPointerActivation } from "../lib/interaction";
import { AnswerPanel } from "./AnswerPanel";
import { ResetIcon } from "./icons";
import { OptionList } from "./OptionList";

export interface NotebookNotice {
  tone: "added" | "removed";
  message: string;
}

interface FlashcardProps {
  question: Question;
  selectedKeys: string[];
  /** Answer was checked: options are locked and marked. */
  revealed: boolean;
  /** Explanation panel is currently expanded. */
  answerVisible: boolean;
  /** Quiet inline feedback after the answer changed the mistake notebook. */
  notice?: NotebookNotice | null;
  onSelect: (key: string) => void;
  onToggleAnswer: () => void;
  onReset: () => void;
}

/** The question card: stem, options, reveal action and (optionally) the answer. */
export function Flashcard({
  question,
  selectedKeys,
  revealed,
  answerVisible,
  notice,
  onSelect,
  onToggleAnswer,
  onReset,
}: FlashcardProps) {
  const answerPanelId = "answer-panel";

  return (
    <article className="flashcard" aria-labelledby="question-stem">
      <h2 className="stem" id="question-stem">
        {question.stem}
      </h2>

      <OptionList
        question={question}
        selectedKeys={selectedKeys}
        revealed={revealed}
        onSelect={onSelect}
      />

      <div className="flashcard-actions">
        <button
          type="button"
          className={`btn-reveal${answerVisible ? " btn-reveal--ghost" : ""}`}
          aria-expanded={answerVisible}
          aria-controls={answerPanelId}
          onClick={(event) => {
            blurAfterPointerActivation(event);
            onToggleAnswer();
          }}
        >
          <span>{answerVisible ? "收起解答" : "查看解答"}</span>
          <kbd aria-hidden="true">空格</kbd>
        </button>

        {revealed ? (
          <button
            type="button"
            className="btn-reset"
            onClick={(event) => {
              blurAfterPointerActivation(event);
              onReset();
            }}
          >
            <ResetIcon />
            重新作答
          </button>
        ) : null}
      </div>

      {notice ? (
        <p className={`notebook-note notebook-note--${notice.tone}`} role="status">
          <span className="notebook-note-icon" aria-hidden="true">
            {notice.tone === "removed" ? "✓" : "＋"}
          </span>
          {notice.message}
        </p>
      ) : null}

      {revealed && answerVisible ? (
        <AnswerPanel id={answerPanelId} question={question} selectedKeys={selectedKeys} />
      ) : null}
    </article>
  );
}
