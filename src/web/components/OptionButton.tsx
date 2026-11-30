import type { QuestionOption } from "@shared/contract";
import type { OptionStatus } from "../model/quiz";
import { blurAfterPointerActivation } from "../lib/interaction";

interface OptionButtonProps {
  option: QuestionOption;
  /** Zero-based position, used for the numeric keyboard shortcut hint. */
  position: number;
  selected: boolean;
  revealed: boolean;
  status: OptionStatus | null;
  onSelect: (key: string) => void;
}

const STATUS_CONTENT: Record<OptionStatus, { icon: string; label: string; tone: string }> = {
  correct: { icon: "✓", label: "正确", tone: "correct" },
  missed: { icon: "✓", label: "正确答案", tone: "missed" },
  wrong: { icon: "✗", label: "你的选择", tone: "wrong" },
};

/** A full-row option button; correctness is conveyed by icon + text, not colour alone. */
export function OptionButton({
  option,
  position,
  selected,
  revealed,
  status,
  onSelect,
}: OptionButtonProps) {
  const statusContent = status ? STATUS_CONTENT[status] : null;
  const classNames = ["option"];

  if (revealed) {
    classNames.push("option--locked");
    if (status === "correct") classNames.push("option--correct");
    else if (status === "wrong") classNames.push("option--wrong");
    else if (status === "missed") classNames.push("option--missed");
    else classNames.push("option--dimmed");
  }

  return (
    <button
      type="button"
      className={classNames.join(" ")}
      aria-pressed={selected}
      aria-disabled={revealed || undefined}
      data-option-index={position}
      onClick={(event) => {
        blurAfterPointerActivation(event);
        onSelect(option.key);
      }}
    >
      <span className="option-key" aria-hidden="true">
        {option.key}
      </span>
      <span className="option-text">{option.text}</span>
      {statusContent ? (
        <span className={`option-status option-status--${statusContent.tone}`}>
          <span className="option-status-icon" aria-hidden="true">
            {statusContent.icon}
          </span>
          {statusContent.label}
        </span>
      ) : null}
    </button>
  );
}
