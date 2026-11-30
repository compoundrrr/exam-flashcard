/** Lightweight, layout-stable loading placeholders. */

const SKELETON_COURSE_COUNT = 3;
const SKELETON_OPTION_COUNT = 4;

export function SidebarListSkeleton() {
  return (
    <div className="course-list-skeleton" aria-hidden="true">
      {Array.from({ length: SKELETON_COURSE_COUNT }, (_, index) => (
        <span key={index} className="skeleton skeleton-course" />
      ))}
    </div>
  );
}

export function FlashcardSkeleton() {
  return (
    <section className="quiz-stage" aria-hidden="true">
      <div className="quiz-head">
        <span className="skeleton skeleton-pill" />
      </div>
      <div className="flashcard flashcard--skeleton">
        <span className="skeleton skeleton-line skeleton-line--wide" />
        <span className="skeleton skeleton-line skeleton-line--medium" />
        <div className="skeleton-options">
          {Array.from({ length: SKELETON_OPTION_COUNT }, (_, index) => (
            <span key={index} className="skeleton skeleton-option" />
          ))}
        </div>
        <span className="skeleton skeleton-button" />
      </div>
      <span className="skeleton skeleton-nav-visual" />
    </section>
  );
}
