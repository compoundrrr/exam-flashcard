import { useId, type ReactNode } from "react";
import { LayersIcon } from "./icons";

interface EmptyStateProps {
  title: string;
  description: string;
  /** Optional file path / command lines rendered as small code blocks. */
  codeLines?: string[];
  hint?: string;
  action?: ReactNode;
}

/** Calm empty state for "no courses yet" and "course without questions". */
export function EmptyState({ title, description, codeLines, hint, action }: EmptyStateProps) {
  const titleId = useId();

  return (
    <section className="state-card" aria-labelledby={titleId}>
      <span className="state-icon" aria-hidden="true">
        <LayersIcon />
      </span>
      <h2 className="state-title" id={titleId}>
        {title}
      </h2>
      <p className="state-description">{description}</p>
      {codeLines && codeLines.length > 0 ? (
        <div className="state-code">
          {codeLines.map((line) => (
            <code key={line}>{line}</code>
          ))}
        </div>
      ) : null}
      {hint ? <p className="state-hint">{hint}</p> : null}
      {action ? <div className="state-actions">{action}</div> : null}
    </section>
  );
}
