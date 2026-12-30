import { describe, expect, it } from 'vitest';
import { inlineText, parseInline, parseMarkdown, toPlainText } from '../src/domain/markdown';

describe('chat text', () => {
  it('reads paragraphs, lists and code', () => {
    const kinds = parseMarkdown('Hi\nthere\n\n1. one\n- two\n```js\nconst a = **1**;\n```\n## End').map((b) => b.kind);
    expect(kinds).toEqual(['text', 'item', 'item', 'code', 'heading']);
  });
  it('keeps code exactly as written, even when it never closes', () => {
    expect(parseMarkdown('```\na **b**\n  c')).toEqual([{ kind: 'code', text: 'a **b**\n  c' }]);
  });
  it('finds bold, code and links', () => {
    expect(parseInline('a **b** `c` [d](https://e.in/f) https://g.in/h.')).toEqual([
      { text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', code: true }, { text: ' ' },
      { text: 'd', url: 'https://e.in/f' }, { text: ' ' }, { text: 'https://g.in/h', url: 'https://g.in/h' }, { text: '.' },
    ]);
  });
  it('does not open anything except web links', () => {
    expect(parseInline('[tap](javascript:alert(1))').some((p) => p.url)).toBe(false);
    expect(parseInline('[tap](tel:123)')).toEqual([{ text: 'tap' }]);
  });
});

describe('tables', () => {
  const src = 'Pay:\n\n| Experience | Range | Median |\n|---|---|---|\n| 2 years | ₹6 L – ₹18 L | **₹12 LPA**<br>in hand |\n| 3 years | ₹9 L |\nDone';
  it('reads a table and fills missing cells', () => {
    const t = parseMarkdown(src)[1];
    if (t.kind !== 'table') throw new Error(t.kind);
    expect(t.head.map(inlineText)).toEqual(['Experience', 'Range', 'Median']);
    expect(t.rows.map((r) => r.map(inlineText))).toEqual([['2 years', '₹6 L – ₹18 L', '₹12 LPA\nin hand'], ['3 years', '₹9 L', '']]);
  });
  it('does not take ordinary lines with a bar for a table', () => {
    expect(parseMarkdown('a | b\nc | d').map((b) => b.kind)).toEqual(['text']);
    expect(parseMarkdown('Title\n---\ntext').some((b) => b.kind === 'table')).toBe(false);
  });
  it('copies words without Markdown signs', () => {
    expect(toPlainText('## Hi\n**Bold** [site](https://a.in)\n\n- one\n- two\n\n|A|B|\n|-|-|\n|1|2|')).toBe('Hi\n\nBold site (https://a.in)\n\n• one\n• two\n\nA\tB\n1\t2');
  });
});
