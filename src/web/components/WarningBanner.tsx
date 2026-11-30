import type { DataWarning } from "@shared/contract";

interface WarningBannerProps {
  warnings: DataWarning[];
}

/** Quiet, non-blocking notice for course directories that could not be loaded. */
export function WarningBanner({ warnings }: WarningBannerProps) {
  if (warnings.length === 0) return null;
  const countLabel = `${warnings.length} 条题库数据`;

  return (
    <div className="warning-banner" role="status">
      <span className="warning-banner-icon" aria-hidden="true">
        !
      </span>
      <div className="warning-banner-body">
        <p className="warning-banner-text">{countLabel}未能加载，相关内容已跳过。</p>
        <details className="warning-banner-details">
          <summary>查看详情</summary>
          <ul>
            {warnings.map((warning, index) => (
              <li key={`${warning.courseId}-${warning.chapterId ?? ""}-${index}`}>
                <code>
                  {warning.chapterId
                    ? `${warning.courseId} / ${warning.chapterId}`
                    : warning.courseId}
                </code>
                <span>{warning.message}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}
