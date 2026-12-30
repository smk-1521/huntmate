import { strToU8, zipSync } from 'fflate';

export type NewFile = { path: string; content: string };

/** Text files that are safe to hand to someone. Programs and scripts that run on a double-click are left out on purpose. */
const TYPES: Record<string, string> = {
  html: 'text/html', md: 'text/markdown', txt: 'text/plain', csv: 'text/csv', json: 'application/json', svg: 'image/svg+xml', css: 'text/css', xml: 'text/xml',
  yml: 'text/plain', yaml: 'text/plain', ics: 'text/calendar', js: 'text/plain', jsx: 'text/plain', ts: 'text/plain', tsx: 'text/plain', mjs: 'text/plain', py: 'text/plain',
  java: 'text/plain', kt: 'text/plain', dart: 'text/plain', php: 'text/plain', sql: 'text/plain', c: 'text/plain', cpp: 'text/plain', cs: 'text/plain', go: 'text/plain', rb: 'text/plain', scss: 'text/plain', vue: 'text/plain',
};
export const FILE_TYPES = Object.keys(TYPES);

const extension = (path: string) => path.split('/').pop()!.split('.').slice(1).pop()?.toLowerCase() ?? '';

/** Keeps folders, but nothing that could climb out of the folder the ZIP is opened in. */
export function cleanPath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .split('/')
    .map((p) => p.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim())
    .filter((p) => p && !/^\.+$/.test(p))
    .join('/');
}

/** Throws in words the AI can act on. */
export function checkFiles(files: NewFile[]): NewFile[] {
  const seen = new Set<string>();
  return files.map((f) => {
    const path = cleanPath(f.path);
    if (!TYPES[extension(path)]) throw new Error(`"${f.path}" cannot be made. Allowed types: ${FILE_TYPES.join(', ')}. For a PDF or Word document, make an .html file: its card has PDF and Word buttons.`);
    if (seen.has(path.toLowerCase())) throw new Error(`"${path}" is there twice`);
    if (!f.content.trim()) throw new Error(`"${path}" is empty`);
    seen.add(path.toLowerCase());
    return { path, content: f.content };
  });
}

const CODE_MARKUP = /^(?:code|span|mark|br|b|i|em|strong)$/i;
const PHONE = '<meta name="viewport" content="width=device-width, initial-scale=1">';
const FIT = '<style>svg,img{max-width:100%}pre{overflow-x:auto}table{display:block;max-width:100%;overflow-x:auto}</style>';

/** The AI often forgets two things in a page: sizing for phones, and that a tag inside a code sample must be shown, not obeyed. */
export function tidyHtml(html: string): string {
  const shown = html
    .split(/(<script\b[\s\S]*?<\/script>)/i)
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(/(<pre\b[^>]*>)([\s\S]*?)(<\/pre>)/gi, (_, open: string, code: string, close: string) =>
            open + code.replace(/<(?=(\/?)([a-z][\w.]*))/gi, (lt, _slash: string, name: string) => (CODE_MARKUP.test(name) ? lt : '&lt;')) + close),
    )
    .join('');
  if (/<meta[^>]+name=["']?viewport/i.test(shown) || !/<head\b[^>]*>/i.test(shown)) return shown;
  return shown.replace(/<head\b[^>]*>/i, (head) => `${head}\n${PHONE}\n${FIT}`);
}

const finished = (f: NewFile) => (extension(f.path) === 'html' ? tidyHtml(f.content) : f.content);

export type Download = { name: string; type: string; data: string | Uint8Array };

/** One file stays as it is. Several become one ZIP that keeps their folders. */
export function toDownload(title: string, files: NewFile[]): Download {
  if (files.length === 1) return { name: files[0].path.split('/').pop()!, type: TYPES[extension(files[0].path)], data: finished(files[0]) };
  const base = cleanPath(title.replace(/\//g, ' ')).replace(/\.zip$/i, '').replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'files';
  return { name: `${base}.zip`, type: 'application/zip', data: zipSync(Object.fromEntries(files.map((f) => [f.path, strToU8(finished(f))]))) };
}

/** A file written out as text in a chat. It can never open, so it must not reach the reader. */
const FAKE_FILE = /(?:<a\b[^>]*)?data:[\w.+-]+\/[\w.+-]+;base64,[A-Za-z0-9+/=\s]{200,}[\s\S]*|-{2,}\s*BEGIN [A-Z ]*(?:ZIP|FILE)[\s\S]*|\b(?=[A-Za-z0-9+/]*\d)(?=[A-Za-z0-9+/]*[A-Z])[A-Za-z0-9+/]{300,}={0,2}[\s\S]*/;
export const removeFakeFile = (text: string) =>
  FAKE_FILE.test(text) ? `${text.replace(FAKE_FILE, '').replace(/`{3}\w*\s*$/, '').trim()}\n\n(I started writing a file as text here, which would not have opened, so I removed it. Say "make it a file" and I will create a real one.)`.trim() : text;
