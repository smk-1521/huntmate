export type Inline = { text: string; bold?: boolean; code?: boolean; url?: string };
export type Block =
  | { kind: 'text' | 'heading'; inline: Inline[] }
  | { kind: 'item'; marker: string; inline: Inline[] }
  | { kind: 'code'; text: string };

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

/** The small part of Markdown that chat answers use. */
export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  let code: string[] | null = null;
  let joined = false;
  for (const line of source.replace(/\r/g, '').split('\n')) {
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
