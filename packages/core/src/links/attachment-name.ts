/** The file extensions of the attachments that Obsidian embeds or links. zambil shows notes, so it never shows these. */
const attachmentExtensions = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "bmp",
  "svg",
  "webp",
  "avif",
  "mp3",
  "wav",
  "m4a",
  "ogg",
  "3gp",
  "flac",
  "webm",
  "mp4",
  "ogv",
  "mov",
  "mkv",
  "pdf",
  "canvas",
  "base",
]);

/** Whether a link name ends in an attachment extension, such as `diagram.png`. The match ignores case. */
export function isAttachmentName(name: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot === -1) return false;
  return attachmentExtensions.has(name.slice(dot + 1).toLowerCase());
}
