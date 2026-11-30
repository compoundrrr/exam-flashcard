import { useId } from "react";
import { AlertIcon } from "./icons";

interface ErrorStateProps {
  title: string;
  message: string;
  hint?: string;
  onRetry: () => void;
}

/** Recoverable error card with the server-provided message and a retry button. */
export function ErrorState({ title, message, hint, onRetry }: ErrorStateProps) {
  const titleId = useId();

  return (
    <section className="state-card state-card--error" role="alert" aria-labelledby={titleId}>
      <span className="state-icon state-icon--error" aria-hidden="true">
        <AlertIcon />
      </span>
      <h2 className="state-title" id={titleId}>
        {title}
      </h2>
      <p className="state-message">{message}</p>
      {hint ? <p className="state-hint">{hint}</p> : null}
      <div className="state-actions">
        <button type="button" className="btn-primary" onClick={onRetry}>
          重试
        </button>
      </div>
    </section>
  );
}
