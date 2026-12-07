/**
 * Text made safe to place in HTML, as element content or inside a double- or single-quoted attribute.
 * Escapes in one pass, so an existing entity such as `&lt;` is escaped too rather than read as markup.
 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, escapeCharacter);
}

const htmlEntities: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeCharacter(character: string): string {
  return htmlEntities[character] ?? character;
}
