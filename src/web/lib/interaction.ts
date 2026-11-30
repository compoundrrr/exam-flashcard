/**
 * Small DOM interaction helpers that do not belong to any single component.
 */

/**
 * Drop focus after a mouse/touch activation so that the global Space shortcut
 * ("reveal answer") keeps working, while keyboard users keep their focus ring.
 * Keyboard-generated clicks report `detail === 0`.
 */
export function blurAfterPointerActivation(
  event: { detail: number; currentTarget: EventTarget | null },
): void {
  if (event.detail > 0 && event.currentTarget instanceof HTMLElement) {
    event.currentTarget.blur();
  }
}
