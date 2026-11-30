import { QUESTION_TYPE_LABELS, type Question } from "@shared/contract";
import { formatQuestionPosition } from "../model/quiz";

interface QuizHeadProps {
  question: Question;
  index: number;
  total: number;
}

/** Type badge and position counter above the card. */
export function QuizHead({ question, index, total }: QuizHeadProps) {
  return (
    <div className="quiz-head">
      <span className="type-badge" data-type={question.type}>
        {QUESTION_TYPE_LABELS[question.type]}
      </span>
      <span className="quiz-counter">{formatQuestionPosition(index, total)}</span>
    </div>
  );
}
