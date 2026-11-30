/** Minimal keyboard legend pinned to the bottom of the review column. */
export function ShortcutHint() {
  return (
    <footer className="shortcut-hint" aria-label="键盘快捷键">
      <span className="hint-item">
        <kbd>←</kbd>
        <kbd>→</kbd>
        <span>切换题目</span>
      </span>
      <span className="hint-sep" aria-hidden="true">
        ·
      </span>
      <span className="hint-item">
        <kbd>1</kbd>
        <span aria-hidden="true">–</span>
        <kbd>4</kbd>
        <span>选择选项</span>
      </span>
      <span className="hint-sep" aria-hidden="true">
        ·
      </span>
      <span className="hint-item">
        <kbd>空格</kbd>
        <span>查看 / 收起解答</span>
      </span>
    </footer>
  );
}
