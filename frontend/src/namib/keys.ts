/** True when a key press belongs to a form field or a browser shortcut, not to the cockpit. */
export function isTyping(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  return event.ctrlKey || event.metaKey || event.altKey
    || Boolean(target?.closest?.('input, select, textarea, [contenteditable="true"]'))
}
