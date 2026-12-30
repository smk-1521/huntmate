import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown } from '../src/domain/markdown';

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
