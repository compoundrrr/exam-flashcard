import { blurAfterPointerActivation } from "../lib/interaction";
import { progressPercent } from "../model/quiz";

interface QuestionNavigatorProps {
  index: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  /**
   * Notebook view: a card was removed but is still displayed, so keep both
   * arrows enabled to let the user flush the removed card (even on the last
   * remaining card) and reach the empty state.
   */
  pendingRemoval?: boolean;
}

/** Previous/next controls and the thin question progress line. */
export function QuestionNavigator({
  index,
  total,
  onPrev,
  onNext,
  pendingRemoval = false,
}: QuestionNavigatorProps) {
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
        disabled={index <= 0 && !pendingRemoval}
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
        disabled={index >= total - 1 && !pendingRemoval}
      >
        <span>下一题</span>
        <span className="nav-arrow" aria-hidden="true">
          →
        </span>
      </button>
    </nav>
  );
}
