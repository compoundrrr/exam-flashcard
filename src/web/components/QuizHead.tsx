import { QUESTION_TYPE_LABELS, type Question } from "@shared/contract";
import { formatQuestionPosition } from "../model/quiz";

interface QuizHeadProps {
  question: Question;
  index: number;
  total: number;
  /** Current scope: chapter title, or 「全部章节」 for the aggregated view. */
  scopeLabel: string;
  /** Mistake-notebook view: adds a 「错题本」 badge and shows course+chapter. */
  notebook?: boolean;
}

/** Type badge, chapter context and position counter above the card. */
export function QuizHead({ question, index, total, scopeLabel, notebook = false }: QuizHeadProps) {
  return (
    <div className={`quiz-head${notebook ? " quiz-head--notebook" : ""}`}>
      <div className="quiz-head-left">
        {notebook ? <span className="notebook-tag">错题本</span> : null}
        <span className="type-badge" data-type={question.type}>
          {QUESTION_TYPE_LABELS[question.type]}
        </span>
        <span className="quiz-context" title={scopeLabel}>
          <span className="quiz-context-sep" aria-hidden="true">
            ·
          </span>
          <span className="sr-only">当前范围：</span>
          <span className="quiz-context-label">{scopeLabel}</span>
        </span>
      </div>
      <span className="quiz-counter">{formatQuestionPosition(index, total)}</span>
    </div>
  );
}
