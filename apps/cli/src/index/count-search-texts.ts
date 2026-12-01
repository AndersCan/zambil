/** A count of the descriptions, triggers and names that search embeds, in words. */
export function countSearchTexts(count: number): string {
  return count === 1
    ? "1 description, trigger or name"
    : `${count} descriptions, triggers and names`;
}
