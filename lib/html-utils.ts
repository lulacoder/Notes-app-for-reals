const TAG_REGEX = /<[^>]*>/g;
const BLOCK_END_REGEX = /<\/(?:p|h[1-6]|li|pre|t[dh])>|<br\s*\/?>/gi;
const TITLE_LENGTH = 100;
const IMAGE_SRC_REGEX = /<img[^>]+src="([^">]+)"/i;

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function stripHtmlToText(html: string): string {
  return normalizeWhitespace(html.replace(/&nbsp;/g, " ").replace(TAG_REGEX, " "));
}

/** Text that keeps the lines, headings and list items of the note, for the assistant to read. */
export function htmlToLines(html: string): string {
  const marked = html
    .replace(/&nbsp;/g, " ")
    .replace(/<h([1-6])[^>]*>/gi, (_, level: string) => `\n${"#".repeat(Number(level))} `)
    .replace(
      /<li[^>]*data-checked="(true|false)"[^>]*>/gi,
      (_, checked: string) => `\n- [${checked === "true" ? "x" : " "}] `,
    )
    .replace(/<li[^>]*>/gi, "\n- ")
    .replace(BLOCK_END_REGEX, "\n")
    .replace(TAG_REGEX, " ");
  const lines = decodeEntities(marked).split("\n").map(normalizeWhitespace);
  // Editors wrap list text in a paragraph, which leaves the marker on a line of its own.
  return lines
    .filter(Boolean)
    .join("\n")
    .replace(/^(-(?: \[[x ]\])?)\n(?!-)/gm, "$1 ");
}

/** The first line with text in it, cut to the length of a title. */
export function extractTitleFromHtml(html: string): string {
  // Stops at the first line, as this runs on every key press.
  let start = 0;
  for (const { index } of html.matchAll(BLOCK_END_REGEX)) {
    const title = titleFromLine(html.slice(start, index));
    if (title) return title;
    start = index;
  }
  return titleFromLine(html.slice(start));
}

function titleFromLine(html: string): string {
  return decodeEntities(stripHtmlToText(html)).slice(0, TITLE_LENGTH).trim();
}

// The characters the editor escapes when it writes HTML.
export function decodeEntities(text: string): string {
  return text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

export function extractFirstImageSrc(html: string): string | null {
  const imgMatch = html.match(IMAGE_SRC_REGEX);
  return imgMatch ? imgMatch[1] : null;
}
