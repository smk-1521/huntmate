import { strToU8, zipSync } from 'fflate';
import { parseDocument } from 'htmlparser2';
import { tidyHtml, type Download, type NewFile } from './files';
import { isWebUrl, parseMarkdown, type Inline } from './markdown';

type Node = ReturnType<typeof parseDocument>['children'][number];
type Tag = Extract<Node, { attribs: unknown }>;

const isTag = (n: Node): n is Tag => 'attribs' in n;
const kids = (n: Node): Node[] => ('children' in n ? (n.children as Node[]) : []);
const esc = (t: string) =>
  t
    // Characters that XML does not allow would stop Word from opening the file.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Only text that reads as a page can become a PDF or a Word document. Tables and code are better as they are. */
export const isDocument = (files: NewFile[]) => files.length === 1 && /\.(html|md|txt)$/i.test(files[0].path);

const inlineHtml = (parts: Inline[]) =>
  parts
    .map((p) => {
      const t = esc(p.text).replace(/\n/g, '<br>');
      return p.url ? `<a href="${esc(p.url)}">${t}</a>` : p.bold ? `<strong>${t}</strong>` : p.code ? `<code>${t}</code>` : t;
    })
    .join('');

function markdownHtml(source: string): string {
  let out = '';
  let list = '';
  let titled = false;
  const setList = (to: string) => {
    if (list !== to) out += (list && `</${list}>`) + (to && `<${to}>`);
    list = to;
  };
  for (const b of parseMarkdown(source)) {
    setList(b.kind === 'item' ? (b.marker === '•' ? 'ul' : 'ol') : '');
    if (b.kind === 'heading') out += titled ? `<h2>${inlineHtml(b.inline)}</h2>` : `<h1>${inlineHtml(b.inline)}</h1>`;
    else if (b.kind === 'item') out += `<li>${inlineHtml(b.inline)}</li>`;
    else if (b.kind === 'code') out += `<pre>${esc(b.text)}</pre>`;
    else if (b.kind === 'table') {
      const row = (cells: Inline[][], tag: string) => `<tr>${cells.map((c) => `<${tag}>${inlineHtml(c)}</${tag}>`).join('')}</tr>`;
      out += `<table>${row(b.head, 'th')}${b.rows.map((r) => row(r, 'td')).join('')}</table>`;
    } else out += `<p>${inlineHtml(b.inline)}</p>`;
    if (b.kind === 'heading') titled = true;
  }
  setList('');
  return out;
}

const PLAIN_STYLE =
  '<style>body{font-family:Arial,sans-serif;font-size:11pt;line-height:1.5;color:#1a1a1a}h1{font-size:20pt}h2{font-size:14pt}pre,code{font-family:monospace;background:#f3f5f4}pre{padding:10px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:5px 8px;text-align:left;vertical-align:top}</style>';

function asHtml({ path, content }: NewFile): string {
  if (/\.html$/i.test(path)) return tidyHtml(content);
  const body = /\.md$/i.test(path)
    ? markdownHtml(content)
    : content
        .split(/\r?\n\s*\r?\n/)
        .map((p) => `<p>${esc(p).replace(/\r?\n/g, '<br>')}</p>`)
        .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${PLAIN_STYLE}</head><body>${body}</body></html>`;
}

/** Blocks scripts and anything from the network: the page was written by an AI and only needs to be drawn. */
const SAFE = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`;
const PAPER =
  '<style>@page{size:A4;margin:14mm}@media print{html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0!important}pre{white-space:pre-wrap!important;overflow-wrap:anywhere}table{display:table!important}tr,svg,img{break-inside:avoid}h1,h2,h3,h4{break-after:avoid}}</style>';

const baseName = (path: string) => path.split('/').pop()!.replace(/\.[^.]+$/, '');

export function toPrintable(file: NewFile): { name: string; html: string } {
  const title = `<title>${esc(baseName(file.path))}</title>`;
  const html = asHtml(file).replace(/<title\b[^>]*>[\s\S]*?<\/title>/i, '');
  const head = html.match(/<head\b[^>]*>/i);
  // The rules must come before anything the page wants to load, and the paper size after the page's own styles.
  const safe = head ? html.replace(head[0], () => `${head[0]}${SAFE}${title}`) : `<!DOCTYPE html><html><head>${SAFE}<meta charset="utf-8">${title}</head><body>${html}</body></html>`;
  return { name: `${baseName(file.path)}.pdf`, html: safe.replace(/<\/head>/i, () => `${PAPER}</head>`) };
}

type Look = { b?: boolean; i?: boolean; u?: boolean; code?: boolean; pre?: boolean; link?: string; raise?: 'superscript' | 'subscript' };
type Place = { style?: string; list?: { id: number; level: number } };

const SKIP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'input', 'select', 'textarea', 'iframe', 'object', 'video', 'audio', 'canvas']);
const BLOCK = new Set(
  'address article aside blockquote body dd details div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr html li main nav ol p pre section summary svg table ul'.split(' '),
);
const LOOKS: Record<string, Look> = { b: { b: true }, strong: { b: true }, i: { i: true }, em: { i: true }, u: { u: true }, code: { code: true }, kbd: { code: true }, samp: { code: true }, sup: { raise: 'superscript' }, sub: { raise: 'subscript' } };
const STYLE: Record<string, string> = { h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', h4: 'Heading4', h5: 'Heading4', h6: 'Heading4', blockquote: 'Quote', figcaption: 'Caption', dt: 'Term', summary: 'Term' };

class WordWriter {
  links: string[] = [];
  lists: ('bullet' | 'number')[] = [];

  private run(text: string, look: Look): string {
    const props =
      (look.link ? '<w:rStyle w:val="Hyperlink"/>' : '') +
      (look.code && !look.pre ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/>' : '') +
      (look.b ? '<w:b/><w:bCs/>' : '') +
      (look.i ? '<w:i/><w:iCs/>' : '') +
      (look.u ? '<w:u w:val="single"/>' : '') +
      (look.raise ? `<w:vertAlign w:val="${look.raise}"/>` : '');
    const body = text
      .split(/(\n|\t)/)
      .map((t) => (t === '\n' ? '<w:br/>' : t === '\t' ? '<w:tab/>' : t ? `<w:t xml:space="preserve">${esc(t)}</w:t>` : ''))
      .join('');
    const run = `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${body}</w:r>`;
    if (!look.link) return run;
    let at = this.links.indexOf(look.link);
    if (at < 0) at = this.links.push(look.link) - 1;
    return `<w:hyperlink r:id="link${at}">${run}</w:hyperlink>`;
  }

  private paragraph(parts: { text: string; look: Look }[], place: Place): string {
    const pre = place.style === 'Code';
    const clean: typeof parts = [];
    for (const p of parts) {
      // Outside code samples, spaces and line ends in HTML count as one space. "\n" here is only ever a <br>.
      const before = clean.at(-1)?.text ?? '\n';
      const text = pre ? p.text : /[\s]$/.test(before) ? p.text.replace(/^ +/, '') : p.text;
      if (text) clean.push({ ...p, text });
    }
    const last = clean.at(-1);
    if (last && !pre) last.text = last.text.replace(/\s+$/, '');
    if (!clean.some((p) => p.text.trim())) return '';
    const list = place.list ? `<w:numPr><w:ilvl w:val="${Math.min(place.list.level, 3)}"/><w:numId w:val="${place.list.id}"/></w:numPr>` : '';
    const style = place.style ?? (place.list ? 'ListParagraph' : '');
    const props = (style ? `<w:pStyle w:val="${style}"/>` : '') + list;
    return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${clean.map((p) => this.run(p.text, p.look)).join('')}</w:p>`;
  }

  flow(nodes: Node[], place: Place = {}, look: Look = {}, level = 0): string {
    let out = '';
    let line: { text: string; look: Look }[] = [];
    let here = place;
    const end = () => {
      const p = this.paragraph(line, here);
      if (p) {
        out += p;
        // Only the first paragraph of a list item gets the bullet.
        if (here.list) here = { style: 'ListMore' };
      }
      line = [];
    };
    const walk = (list: Node[], l: Look) => {
      for (const n of list) {
        if (n.type === 'text') {
          const data = (n as unknown as { data: string }).data;
          line.push({ text: l.pre ? data.replace(/\r/g, '') : data.replace(/\s+/g, ' '), look: l });
          continue;
        }
        if (!isTag(n) || SKIP.has(n.name)) continue;
        if (n.name === 'br') line.push({ text: '\n', look: l });
        else if (n.name === 'img') line.push({ text: n.attribs.alt ? `[Picture: ${n.attribs.alt}]` : '', look: { ...l, i: true } });
        else if (!BLOCK.has(n.name)) {
          const href = n.name === 'a' ? (n.attribs.href ?? '').trim() : '';
          walk(kids(n), { ...l, ...LOOKS[n.name], ...(isWebUrl(href) || /^mailto:[^\s]+$/i.test(href) ? { link: href } : {}) });
        } else {
          end();
          out += this.block(n, here, l, level);
        }
      }
    };
    walk(nodes, look);
    end();
    return out;
  }

  private block(n: Tag, place: Place, look: Look, level: number): string {
    const name = n.name;
    if (name === 'hr') return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BBBBBB"/></w:pBdr></w:pPr></w:p>';
    if (name === 'svg') {
      const about = n.attribs['aria-label'] ?? '';
      return this.paragraph([{ text: `[Diagram${about ? `: ${about}` : ''}. See it in the PDF or the web page.]`, look: { i: true } }], { style: 'Caption' });
    }
    if (name === 'table') return this.table(n);
    if (name === 'pre') {
      const inside = this.flow(kids(n), { style: 'Code' }, { pre: true });
      // A code sample usually starts and ends on its own line.
      return inside.replace(/(<w:r>)<w:br\/>/, '$1').replace(/<w:br\/>(<\/w:r><\/w:p>)$/, '$1');
    }
    if (name === 'ul' || name === 'ol') {
      const id = this.lists.push(name === 'ul' ? 'bullet' : 'number');
      return kids(n)
        .map((li) => (isTag(li) && li.name === 'li' ? this.flow(kids(li), { list: { id, level } }, look, level + 1) : isTag(li) ? this.flow([li], {}, look, level + 1) : ''))
        .join('');
    }
    return this.flow(kids(n), STYLE[name] ? { style: STYLE[name] } : place, look, level);
  }

  private table(table: Tag): string {
    const rows: Tag[] = [];
    let caption = '';
    const find = (n: Node) => {
      for (const c of kids(n)) {
        if (!isTag(c)) continue;
        if (c.name === 'tr') rows.push(c);
        else if (c.name === 'caption') caption += this.flow(kids(c), { style: 'Caption' });
        else if (/^t(head|body|foot)$/.test(c.name)) find(c);
      }
    };
    find(table);
    const span = (c: Tag, key: string) => Math.min(Math.max(parseInt(c.attribs[key] ?? '1', 10) || 1, 1), 50);
    const open: { left: number; wide: number }[] = [];
    const lines = rows.map((tr) => {
      const cells: { xml: string; wide: number; merge?: 'restart' | 'continue' }[] = [];
      let col = 0;
      const carry = () => {
        while (open[col]?.left > 0) {
          const o = open[col];
          o.left--;
          cells.push({ xml: '<w:p/>', wide: o.wide, merge: 'continue' });
          col += o.wide;
        }
      };
      for (const c of kids(tr)) {
        if (!isTag(c) || (c.name !== 'td' && c.name !== 'th')) continue;
        carry();
        const wide = span(c, 'colspan');
        const tall = span(c, 'rowspan');
        if (tall > 1) open[col] = { left: tall - 1, wide };
        // Word needs a paragraph at the end of every cell, also after a table inside it.
        const inside = this.flow(kids(c), { style: 'Cell' }, c.name === 'th' ? { b: true } : {});
        cells.push({ xml: inside.endsWith('</w:p>') ? inside : `${inside}<w:p/>`, wide, merge: tall > 1 ? 'restart' : undefined });
        col += wide;
      }
      carry();
      return { cells, col, head: kids(tr).some((c) => isTag(c) && c.name === 'th') && !kids(tr).some((c) => isTag(c) && c.name === 'td') };
    });
    const cols = Math.max(0, ...lines.map((l) => l.col));
    if (!cols) return caption;
    const width = Math.floor(9638 / cols);
    const xml = lines
      .filter((l) => l.cells.length)
      .map(({ cells, col, head }) => {
        for (; col < cols; col++) cells.push({ xml: '<w:p/>', wide: 1 });
        const body = cells
          .map((c) => {
            const merge = c.merge ? `<w:vMerge${c.merge === 'restart' ? ' w:val="restart"' : ''}/>` : '';
            return `<w:tc><w:tcPr><w:tcW w:w="${width * c.wide}" w:type="dxa"/>${c.wide > 1 ? `<w:gridSpan w:val="${c.wide}"/>` : ''}${merge}${head ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EEEB"/>' : ''}</w:tcPr>${c.xml}</w:tc>`;
          })
          .join('');
        return `<w:tr><w:trPr><w:cantSplit/>${head ? '<w:tblHeader/>' : ''}</w:trPr>${body}</w:tr>`;
      })
      .join('');
    const edge = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((e) => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="B5BFBA"/>`).join('');
    return `${caption}<w:tbl><w:tblPr><w:tblW w:w="${width * cols}" w:type="dxa"/><w:tblBorders>${edge}</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(cols)}</w:tblGrid>${xml}</w:tbl><w:p><w:pPr><w:spacing w:after="60"/></w:pPr></w:p>`;
  }
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const PKG = 'http://schemas.openxmlformats.org/package/2006';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const style = (id: string, name: string, para: string, run = '') =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${/^Heading/.test(id) ? '<w:next w:val="Normal"/>' : ''}<w:qFormat/><w:pPr>${para}</w:pPr><w:rPr>${run}</w:rPr></w:style>`;
const heading = (n: number, size: number, before: number) =>
  style(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:spacing w:before="${before}" w:after="100" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`, `<w:b/><w:bCs/><w:color w:val="1C4A40"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`);
const STYLES =
  `${XML}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Nirmala UI"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="140" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
  '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
  heading(1, 40, 0) + heading(2, 28, 300) + heading(3, 24, 240) + heading(4, 22, 200) +
  style('ListParagraph', 'List Paragraph', '<w:spacing w:after="60"/>') +
  style('ListMore', 'List Continue', '<w:spacing w:after="60"/><w:ind w:left="567"/>') +
  style('Quote', 'Quote', '<w:ind w:left="400" w:right="400"/>', '<w:i/><w:iCs/><w:color w:val="4A5B55"/>') +
  style('Caption', 'caption', '<w:spacing w:after="140"/>', '<w:color w:val="566962"/><w:sz w:val="20"/>') +
  style('Term', 'Term', '<w:keepNext/><w:spacing w:after="40"/>', '<w:b/><w:bCs/>') +
  style('Cell', 'Table Text', '<w:spacing w:before="40" w:after="40" w:line="252" w:lineRule="auto"/>', '<w:sz w:val="20"/><w:szCs w:val="20"/>') +
  style('Code', 'Code', '<w:shd w:val="clear" w:color="auto" w:fill="F1F4F3"/><w:spacing w:before="60" w:after="160" w:line="252" w:lineRule="auto"/>', '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/>') +
  '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0B57A4"/><w:u w:val="single"/></w:rPr></w:style></w:styles>';

const levels = (kind: 'bullet' | 'number') =>
  [0, 1, 2, 3]
    .map((l) => {
      const text = kind === 'bullet' ? ['•', '◦', '▪', '•'][l] : `%${l + 1}.`;
      return `<w:lvl w:ilvl="${l}"><w:start w:val="1"/><w:numFmt w:val="${kind === 'bullet' ? 'bullet' : l % 2 ? 'lowerLetter' : 'decimal'}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${567 + l * 400}" w:hanging="340"/></w:pPr></w:lvl>`;
    })
    .join('');

/** Writes a real .docx: headings, lists, tables, links and code stay editable. Diagrams are left to the PDF. */
export function toWord(file: NewFile): Download {
  const word = new WordWriter();
  const body = word.flow(parseDocument(asHtml(file)).children) || '<w:p/>';
  const doc = `${XML}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const numbering = `${XML}<w:numbering ${W}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${levels('bullet')}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${levels('number')}</w:abstractNum>${word.lists
    .map((kind, i) => `<w:num w:numId="${i + 1}"><w:abstractNumId w:val="${kind === 'bullet' ? 0 : 1}"/>${kind === 'number' ? [0, 1, 2, 3].map((l) => `<w:lvlOverride w:ilvl="${l}"><w:startOverride w:val="1"/></w:lvlOverride>`).join('') : ''}</w:num>`)
    .join('')}</w:numbering>`;
  const part = (name: string, type: string) => `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`;
  const parts: Record<string, string> = {
    '[Content_Types].xml': `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${part('document', 'document.main')}${part('styles', 'styles')}${part('numbering', 'numbering')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="doc" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="numbering" Type="${REL}/numbering" Target="numbering.xml"/>${word.links.map((l, i) => `<Relationship Id="link${i}" Type="${REL}/hyperlink" Target="${esc(l)}" TargetMode="External"/>`).join('')}</Relationships>`,
    'word/document.xml': doc,
    'word/styles.xml': STYLES,
    'word/numbering.xml': numbering,
  };
  return {
    name: `${baseName(file.path)}.docx`,
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    data: zipSync(Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, strToU8(v)]))),
  };
}
