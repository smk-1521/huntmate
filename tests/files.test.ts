import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { initialState, send } from '../src/agent/loop';
import { answerRoom, createGroqProvider, recentMessages } from '../src/agent/providers/groq';
import { FILE_TOOL } from '../src/agent/tools';
import type { Message } from '../src/agent/types';
import { checkFiles, cleanPath, removeFakeFile, tidyHtml, toDownload } from '../src/domain/files';
import { makeWorld, scripted } from './helpers';

const page = { path: 'react-guide.html', content: '<!doctype html><h1>React 80/20 ₹</h1>' };
const make = (files: unknown, id = 'f1') => ({ id, name: FILE_TOOL, input: { title: 'React hooks demo', files } });

describe('files the AI makes', () => {
  it('one file is downloaded as it is', () => {
    expect(toDownload('x', [page])).toEqual({ name: 'react-guide.html', type: 'text/html', data: page.content });
  });
  it('several files become a real ZIP that opens again, with folders', () => {
    const d = toDownload('React hooks: demo', checkFiles([{ path: 'src/App.jsx', content: 'export default 1' }, page]));
    expect(d).toMatchObject({ name: 'react-hooks-demo.zip', type: 'application/zip' });
    const back = unzipSync(d.data as Uint8Array);
    expect(Object.keys(back)).toEqual(['src/App.jsx', 'react-guide.html']);
    expect(strFromU8(back['react-guide.html'])).toBe(page.content);
  });
  it('shows tags in code samples and sizes the page for phones', () => {
    const page = '<html><head></head><body><p>Hi</p><pre class="code"><code>return <p>{w}px</p>;\n&lt;div&gt; a < b <App.Row/></code></pre><script>x = "<pre><p>"</script></body></html>';
    const out = tidyHtml(page);
    expect(out).toContain('<code>return &lt;p>{w}px&lt;/p>;\n&lt;div&gt; a < b &lt;App.Row/></code></pre>');
    expect(out).toContain('<body><p>Hi</p>');
    expect(out).toContain('<script>x = "<pre><p>"</script>');
    expect(out.match(/viewport/g)).toHaveLength(1);
    expect(tidyHtml(out)).toBe(out);
    expect(toDownload('x', [{ path: 'a.html', content: page }]).data).toBe(out);
  });
  it('paths cannot leave the folder, and programs are refused', () => {
    expect(cleanPath('../../C:\\Windows\\a.txt')).toBe('C/Windows/a.txt');
    for (const path of ['run.bat', 'a.exe', 'b.sh', 'c.ps1', 'noending', 'cv.pdf', 'a.html.exe']) expect(() => checkFiles([{ path, content: 'x' }])).toThrow(/cannot be made/);
    expect(() => checkFiles([page, page])).toThrow(/twice/);
    expect(() => checkFiles([{ path: 'a.md', content: '  ' }])).toThrow(/empty/);
  });
  it('the agent makes a file without asking for approval, and is told when it cannot', async () => {
    const ok = await send(initialState, 'make it a file', scripted({ toolCalls: [make([page])] }, { text: 'Here is your guide.' }), makeWorld());
    expect(ok.messages[2]).toMatchObject({ role: 'tool', results: [{ isError: false }] });
    expect(JSON.stringify(ok.messages[2])).toContain('react-guide.html');
    const no = await send(initialState, 'pdf please', scripted({ toolCalls: [make([{ path: 'a.pdf', content: 'x' }])] }, { text: 'I cannot make PDFs.' }), makeWorld());
    expect(JSON.stringify(no.messages[2])).toContain('PDF and Word buttons');
  });
});

describe('fake files', () => {
  const blob = 'UEsDBBQAAAAIABtWc1W3'.repeat(30);
  it('never reach the reader', () => {
    for (const fake of [`Click here: <a href="data:application/zip;base64,${blob}">`, `Decode this:\n\`\`\`\n---BEGIN ZIP---\nUEsD\n---END ZIP---\n\`\`\``, `Here:\n${blob}`]) {
      const shown = removeFakeFile(fake);
      expect(shown).not.toMatch(/UEsD|BEGIN ZIP|href/);
      expect(shown).toContain('create a real one');
    }
  });
  it('leaves honest answers alone', () => {
    for (const fine of ['A data: link looks like `data:image/png;base64,iVBORw0KGgo=`', 'const token = "abc123";', '```js\nuseEffect(() => {}, []);\n```']) expect(removeFakeFile(fine)).toBe(fine);
  });
  it('are removed from real Groq answers', async () => {
    const reply = (async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: `Download:\n${blob}` } }] })) as unknown as typeof fetch;
    const s = await send(initialState, 'zip?', createGroqProvider('gsk_x', reply), makeWorld());
    expect(JSON.stringify(s.messages)).not.toContain('UEsD');
  });
});

describe('staying inside the free limit', () => {
  const big = 'x'.repeat(20_000);
  const chat: Message[] = [
    { role: 'user', text: 'guide' },
    { role: 'assistant', text: '', toolCalls: [make([{ path: 'a.html', content: big }])] },
    { role: 'tool', results: [{ callId: 'f1', name: FILE_TOOL, output: '{}', isError: false }] },
  ];
  it('does not send a finished file back, but remembers it for a change request', () => {
    expect(JSON.stringify(recentMessages(chat)).length).toBeLessThan(600);
    const next = JSON.stringify(recentMessages([...chat, { role: 'assistant', text: 'Done', toolCalls: [] }, { role: 'user', text: 'make it blue' }]));
    expect(next.length).toBeGreaterThan(6000);
    expect(next.length).toBeLessThan(7000);
  });
  it('keeps room for the answer', () => {
    expect(answerRoom([{ content: 'hi' }], [])).toBe(5000);
    expect(answerRoom([{ content: 'x'.repeat(12_000) }], [])).toBeLessThan(4600);
    expect(answerRoom([{ content: big + big }], [])).toBe(1500);
  });
});
