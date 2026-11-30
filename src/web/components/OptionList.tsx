import type { Question } from "@shared/contract";
import { getOptionStatus } from "../model/quiz";
import { OptionButton } from "./OptionButton";

interface OptionListProps {
  question: Question;
  selectedKeys: string[];
  revealed: boolean;
  onSelect: (key: string) => void;
}

/** Stacked option buttons for single, multiple and judge questions. */
export function OptionList({ question, selectedKeys, revealed, onSelect }: OptionListProps) {
  return (
    <div className="options" role="group" aria-label="选项">
      {question.options.map((option, index) => (
        <OptionButton
          key={option.key}
          option={option}
          position={index}
          selected={selectedKeys.includes(option.key)}
          revealed={revealed}
          status={revealed ? getOptionStatus(question, selectedKeys, option.key) : null}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
