import { blurAfterPointerActivation } from "../lib/interaction";
import { progressPercent } from "../model/quiz";

interface QuestionNavigatorProps {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
}

/** Previous/next controls and the thin question progress line. */
export function QuestionNavigator({ index, total, onPrev, onNext }: QuestionNavigatorProps) {
  const percent = progressPercent(index, total);

  return (
    <nav className="navigator" aria-label="题目导航">
      <button
        type="button"
        className="nav-btn"
        onClick={(event) => {
          blurAfterPointerActivation(event);
          onPrev();
        }}
        disabled={index <= 0}
      >
        <span className="nav-arrow" aria-hidden="true">
          ←
        </span>
        <span>上一题</span>
      </button>

      <div className="progress">
        <div
          className="progress-track"
          role="progressbar"
          aria-label="题目进度"
          aria-valuemin={1}
          aria-valuemax={Math.max(total, 1)}
          aria-valuenow={index + 1}
        >
          <div className="progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <span className="progress-count" aria-hidden="true">
          {index + 1} / {total}
        </span>
      </div>

      <button
        type="button"
        className="nav-btn"
        onClick={(event) => {
          blurAfterPointerActivation(event);
          onNext();
        }}
        disabled={index >= total - 1}
      >
        <span>下一题</span>
        <span className="nav-arrow" aria-hidden="true">
          →
        </span>
      </button>
    </nav>
  );
}
