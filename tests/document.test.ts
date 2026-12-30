import { strFromU8, unzipSync } from 'fflate';
import { XMLParser } from './xml';
import { describe, expect, it } from 'vitest';
import { isDocument, toPrintable, toWord } from '../src/domain/document';

const html = (body: string, head = '') => ({ path: 'react-guide.html', content: `<!DOCTYPE html><html><head><title>x</title>${head}</head><body>${body}</body></html>` });
const open = (file: { path: string; content: string }) => {
  const parts = Object.fromEntries(Object.entries(unzipSync(toWord(file).data as Uint8Array)).map(([k, v]) => [k, strFromU8(v)]));
  for (const xml of Object.values(parts)) XMLParser(xml);
  return { doc: parts['word/document.xml'], ...parts } as Record<string, string>;
};
const text = (xml: string) => [...xml.matchAll(/<w:p>[\s\S]*?<\/w:p>/g)].map((p) => [...p[0].matchAll(/<w:t [^>]*>([^<]*)<|<w:(br)\/>/g)].map((m) => (m[2] ? '\n' : m[1])).join(''));

describe('Word and PDF', () => {
  it('only a single page of text gets the extra buttons', () => {
    expect(isDocument([{ path: 'a.html', content: 'x' }])).toBe(true);
    for (const files of [[{ path: 'a.csv', content: 'x' }], [{ path: 'a.html', content: 'x' }, { path: 'b.md', content: 'x' }]]) expect(isDocument(files)).toBe(false);
  });
  it('keeps headings, bold, lists, code and links', () => {
    const w = open(html('<h1>React</h1>\n<p>Use <b>state</b>\n  &amp; <code>props</code> ₹ <a href="https://react.dev/?a=1&amp;b=2">docs</a><a href="javascript:x()">bad</a></p><ol><li>One<ul><li>Inner</li></ul></li><li>Two</li></ol><ol><li>Again</li></ol><pre><code>\nreturn <p>{w}</p>;\n  a &lt; b\n</code></pre><script>steal()</script>'));
    expect(text(w.doc)).toEqual(['React', 'Use state &amp; props ₹ docsbad', 'One', 'Inner', 'Two', 'Again', 'return &lt;p&gt;{w}&lt;/p&gt;;\n  a &lt; b']);
    expect(w.doc).toContain('w:val="Heading1"');
    expect(w['word/_rels/document.xml.rels']).toContain('Target="https://react.dev/?a=1&amp;b=2"');
    expect(JSON.stringify(w)).not.toMatch(/javascript:|steal/);
    // A second numbered list starts at 1 again.
    expect(w['word/numbering.xml'].match(/<w:num /g)).toHaveLength(3);
  });
  it('tables keep every row the same width, also with joined cells', () => {
    const { doc } = open(html('<table><tr><th>A</th><th>B</th><th>C</th></tr><tr><td rowspan="2">1</td><td colspan="2">2</td></tr><tr><td>3</td></tr><tr><td></td></tr></table>'));
    for (const row of doc.match(/<w:tr>[\s\S]*?<\/w:tr>/g)!) {
      const wide = [...row.matchAll(/<w:tcPr>[\s\S]*?<\/w:tcPr>/g)].reduce((n, c) => n + Number(c[0].match(/gridSpan w:val="(\d+)"/)?.[1] ?? 1), 0);
      expect(wide).toBe(3);
    }
  });
  it('says where a diagram went, and never makes a file Word cannot open', () => {
    expect(text(open(html('<svg aria-label="The React loop"><text>Hi</text></svg>')).doc)).toEqual(['[Diagram: The React loop. See it in the PDF or the web page.]']);
    for (const body of ['', '<p>bad \u0001\u0008 mark</p>', '<table></table>', '<p>open <b>never closed', '<table><tr><td><table><tr><td>in</td></tr></table></td></tr></table>', '<ul>loose<li></li></ul>']) open(html(body));
  });
  it('Markdown and plain text work too', () => {
    expect(text(open({ path: 'n.md', content: '# T\n\nHi **you**\n\n- a\n- b\n\n| A | B |\n|---|---|\n| 1 | 2 |' }).doc)).toEqual(['T', 'Hi you', 'a', 'b', 'A', 'B', '1', '2', '']);
    expect(text(open({ path: 'n.txt', content: 'one\ntwo\n\n<b>three' }).doc)).toEqual(['one\ntwo', '&lt;b&gt;three']);
  });
  it('the page for the PDF cannot run scripts or call out, whatever the AI wrote', () => {
    const p = toPrintable(html('<h1>$& cost</h1>', '<style>a{}</style><script src="https://x.y/z.js"></script>'));
    expect(p.name).toBe('react-guide.pdf');
    expect(p.html.indexOf('Content-Security-Policy')).toBeLessThan(p.html.indexOf('<script'));
    expect(p.html).toContain('<h1>$& cost</h1>');
    expect(p.html).toContain('<title>react-guide</title>');
    expect(toPrintable({ path: 'a.html', content: '<h1>Hi</h1>' }).html).toContain('Content-Security-Policy');
  });
});
