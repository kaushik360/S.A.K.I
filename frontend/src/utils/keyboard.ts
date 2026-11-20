/**
 * True when the user is typing in a text box.
 *
 * Global shortcuts (D = debug panel, O = orbit controls) must ignore key
 * presses while typing, otherwise typing "Hello" in the chat would toggle
 * the debug panel.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}
