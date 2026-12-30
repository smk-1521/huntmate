export type Inline = { text: string; bold?: boolean; code?: boolean; url?: string };
export type Block =
  | { kind: 'text' | 'heading'; inline: Inline[] }
  | { kind: 'item'; marker: string; inline: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'table'; head: Inline[][]; rows: Inline[][][] };

export const isWebUrl = (url: string) => /^https?:\/\/[^\s]+$/i.test(url);

const TOKEN = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\((\S+?)\)|(https?:\/\/[^\s)\]]+[^\s)\].,;:!?])/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ text: m[1], bold: true });
    else if (m[2] !== undefined) out.push({ text: m[2], code: true });
    // Only web links may be opened. Anything else the model writes stays as plain words.
    else if (m[3] !== undefined) out.push(isWebUrl(m[4]) ? { text: m[3], url: m[4] } : { text: m[3] });
    else out.push({ text: m[5], url: m[5] });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const cells = (line: string): Inline[][] =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split(/(?<!\\)\|/)
    .map((c) => parseInline(c.replace(/\\\|/g, '|').replace(/<br\s*\/?>/gi, '\n').trim()));

/** The small part of Markdown that chat answers use. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r/g, '').split('\n');
  let code: string[] | null = null;
  let joined = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('```')) {
      if (code) blocks.push({ kind: 'code', text: code.join('\n') });
      code = code ? null : [];
      joined = false;
      continue;
    }
    if (code) {
      code.push(line);
      continue;
    }
    if (line.includes('|') && lines[i + 1]?.includes('|') && RULE.test(lines[i + 1])) {
      const head = cells(line);
      const rows: Inline[][][] = [];
      i++;
      // Models sometimes write too few or too many cells, so every row is made as wide as the first.
      while (lines[i + 1]?.trim() && lines[i + 1].includes('|')) {
        const row = cells(lines[++i]);
        rows.push(head.map((_, c) => row[c] ?? []));
      }
      blocks.push({ kind: 'table', head, rows });
      joined = false;
      continue;
    }
    // A line of dashes only separates parts, and the spacing already does that.
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      joined = false;
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.*)/);
    const item = line.match(/^\s*(?:([-*•])|(\d+[.)]))\s+(.*)/);
    if (!line.trim()) joined = false;
    else if (heading) blocks.push({ kind: 'heading', inline: parseInline(heading[1].replace(/\*\*/g, '')) });
    else if (item) blocks.push({ kind: 'item', marker: item[2] ?? '•', inline: parseInline(item[3]) });
    else {
      const last = blocks.at(-1);
      if (joined && last?.kind === 'text') last.inline.push({ text: '\n' }, ...parseInline(line));
      else blocks.push({ kind: 'text', inline: parseInline(line) });
      joined = true;
      continue;
    }
    joined = false;
  }
  if (code) blocks.push({ kind: 'code', text: code.join('\n') });
  return blocks;
}

export const inlineText = (parts: Inline[]) => parts.map((p) => p.text).join('');

/** What "Copy" gives: the words without Markdown signs, ready to paste into a message. Table cells become tabs, so sheets can read them. */
export function toPlainText(source: string): string {
  const words = (parts: Inline[]) => parts.map((p) => (p.url && p.url !== p.text ? `${p.text} (${p.url})` : p.text)).join('');
  const row = (r: Inline[][]) => r.map((c) => words(c).replace(/\n/g, ' ')).join('\t');
  let out = '';
  let before = '';
  for (const b of parseMarkdown(source)) {
    const text = b.kind === 'code' ? b.text : b.kind === 'table' ? [b.head, ...b.rows].map(row).join('\n') : b.kind === 'item' ? `${b.marker} ${words(b.inline)}` : words(b.inline);
    if (out) out += b.kind === 'item' && before === 'item' ? '\n' : '\n\n';
    out += text;
    before = b.kind;
  }
  return out;
}
