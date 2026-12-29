/** Escapes each control character (U+0000-U+001F, U+007F) as JSON.stringify does, so a message stays one line. */
export function escapeControls(text: string): string {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f ? JSON.stringify(char).slice(1, -1) : char;
  }).join("");
}
