/**
 * The product texts in data/*.json are typed by hand. This reads the little
 * formatting they use, so RichText.svelte can draw it:
 *
 *   **bold**   *italic*    spaces just inside the stars are fine
 *   an empty line          starts a new paragraph
 *   a single line break    is kept
 *   "- " or "• "           starts a list item
 *
 * A ** without its pair is dropped, so stars never reach the page by accident.
 * A lone * (5 * 3, a footnote*) stays as typed. Nothing is ever read as HTML.
 */

/** @typedef {{ text: string, bold: boolean, italic: boolean }} Span */
/** @typedef {{ spans: Span[], items?: undefined } | { items: Span[][], spans?: undefined }} Block */

const BULLET = /^\s*[-•]\s+/;

/** @param {string} text @returns {Span[]} */
function parseSpans(text) {
  const parts = text.split(/(\*+)/); // odd positions are runs of stars
  /** @type {Span[]} */
  const spans = [];
  let bold = false;
  let italic = false;

  /** @param {string} value */
  const add = (value) => {
    const last = spans[spans.length - 1];
    if (last && last.bold === bold && last.italic === italic) last.text += value;
    else if (value) spans.push({ text: value, bold, italic });
  };
  /** @param {number} at */
  const hasPair = (at) =>
    parts.some((run, i) => i > at && i % 2 === 1 && (run.length === parts[at].length || run.length === 3));

  parts.forEach((part, i) => {
    if (i % 2 === 0) return add(part);
    if (part.length === 1) {
      const opens = /^\S/.test(parts[i + 1]) && !/[\p{L}\p{N}]$/u.test(parts[i - 1]) && hasPair(i);
      if (italic) italic = false;
      else if (opens) italic = true;
      else add(part);
    } else if (part.length === 2) {
      bold = !bold && hasPair(i);
    } else if (part.length === 3) {
      const opens = !bold && !italic && hasPair(i);
      bold = opens;
      italic = opens;
    }
  });
  return spans;
}

/** @param {string} text @returns {Block[]} */
export function parseBlocks(text) {
  /** @type {Block[]} */
  const blocks = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    /** @type {{ list: boolean, lines: string[] }[]} */
    const groups = [];
    for (const line of chunk.split('\n')) {
      if (!line.trim()) continue;
      const list = BULLET.test(line);
      if (groups[groups.length - 1]?.list !== list) groups.push({ list, lines: [] });
      groups[groups.length - 1].lines.push(list ? line.replace(BULLET, '') : line.trim());
    }
    for (const { list, lines } of groups) {
      blocks.push(list ? { items: lines.map(parseSpans) } : { spans: parseSpans(lines.join('\n')) });
    }
  }
  return blocks;
}

/** The same text without its formatting, on one line: for excerpts and search engines. */
export function plainText(/** @type {string} */ text) {
  return parseBlocks(text)
    .flatMap((block) => block.items ?? [block.spans])
    .map((spans) => spans.map((span) => span.text).join(''))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
