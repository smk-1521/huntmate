/** Throws when XML is not well formed. Word refuses such files. */
export function XMLParser(xml: string): void {
  const open: string[] = [];
  let at = 0;
  for (const m of xml.matchAll(/<(\/?)([\w:?.-]+)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/|\?)?>/g)) {
    if (/[<>]/.test(xml.slice(at, m.index))) throw new Error(`Stray bracket near ${xml.slice(at, at + 80)}`);
    at = m.index + m[0].length;
    if (m[4]) continue;
    if (!m[1]) open.push(m[2]);
    else if (open.pop() !== m[2]) throw new Error(`Wrong end tag ${m[2]}`);
  }
  if (open.length || xml.slice(at).trim() || /&(?!amp;|lt;|gt;|quot;)/.test(xml)) throw new Error('XML is not well formed');
}
