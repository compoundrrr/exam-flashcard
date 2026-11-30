import type { Question } from "@shared/contract";
import { formatAnswerKeys, getVerdict, type AnswerVerdict } from "../model/quiz";

interface AnswerPanelProps {
  id: string;
  question: Question;
  selectedKeys: string[];
}

const VERDICT_CONTENT: Record<AnswerVerdict, { icon: string; label: string }> = {
  correct: { icon: "✓", label: "回答正确" },
  incorrect: { icon: "✗", label: "回答错误" },
  unanswered: { icon: "–", label: "本题未作答" },
};

/** Revealed answer: verdict, correct keys, explanation and optional tags. */
export function AnswerPanel({ id, question, selectedKeys }: AnswerPanelProps) {
  const verdict = getVerdict(question, selectedKeys);
  const verdictContent = VERDICT_CONTENT[verdict];

  return (
    <section className="answer-panel" id={id} aria-label="解答">
      <div className="answer-summary">
        <p className={`verdict verdict--${verdict}`} role="status">
          <span className="verdict-icon" aria-hidden="true">
            {verdictContent.icon}
          </span>
          <span>{verdictContent.label}</span>
        </p>
        <p className="answer-keys">
          <span className="answer-keys-label">正确答案</span>
          <strong>{formatAnswerKeys(question)}</strong>
        </p>
      </div>

      <div className="explanation">
        <h3 className="explanation-label">解析</h3>
        <p className="explanation-text">{question.explanation}</p>
      </div>

      {question.tags && question.tags.length > 0 ? (
        <ul className="tag-list" aria-label="知识标签">
          {question.tags.map((tag) => (
            <li key={tag} className="tag">
              {tag}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
