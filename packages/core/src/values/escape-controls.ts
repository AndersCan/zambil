/** Escapes each control character (U+0000-U+001F, U+007F) as an escape sequence, so a message stays one line. */
export function escapeControls(text: string): string {
  return Array.from(text, (char) => {
    const code = char.charCodeAt(0);
    if (code === 0x7f) return "\\u007f";
    return code < 0x20 ? JSON.stringify(char).slice(1, -1) : char;
  }).join("");
}
