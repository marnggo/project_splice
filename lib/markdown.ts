// Minimal block parser for step outputs: the subset our fixtures and the step prompt produce.
// Line-based, so half-streamed text always parses (an unclosed fence renders as code so far).
// shortcut: no nested lists or links; swap for react-markdown + remark-gfm if live output needs them.

export type Block =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'quote'; text: string }
  | { kind: 'list'; ordered: boolean; items: { text: string; checked: boolean | null }[] }
  | { kind: 'code'; text: string }
  | { kind: 'table'; head: string[]; rows: string[][] };

const cells = (line: string) =>
  line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

export function parseBlocks(src: string): Block[] {
  const lines = src.split('\n');
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith('```')) {
      const body: string[] = [];
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) body.push(lines[i]);
      i++; // closing fence (or past end while streaming)
      out.push({ kind: 'code', text: body.join('\n') });
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      out.push({ kind: 'heading', level: h[1].length as 1 | 2 | 3, text: h[2] });
      i++;
      continue;
    }
    if (line.trimStart().startsWith('|')) {
      const rows: string[][] = [];
      for (; i < lines.length && lines[i].trimStart().startsWith('|'); i++) {
        if (!/^\s*\|?\s*:?-{2,}/.test(lines[i])) rows.push(cells(lines[i])); // skip |---|---| separator
      }
      out.push({ kind: 'table', head: rows[0] ?? [], rows: rows.slice(1) });
      continue;
    }
    if (line.startsWith('>')) {
      const body: string[] = [];
      for (; i < lines.length && lines[i].startsWith('>'); i++) body.push(lines[i].replace(/^>\s?/, ''));
      out.push({ kind: 'quote', text: body.join(' ') });
      continue;
    }
    const li = /^\s*([-*]|\d+\.)\s+(.*)$/;
    if (li.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: { text: string; checked: boolean | null }[] = [];
      for (; i < lines.length && li.test(lines[i]); i++) {
        const text = li.exec(lines[i])![2];
        const box = /^\[( |x)\]\s+(.*)$/i.exec(text);
        items.push(box ? { text: box[2], checked: box[1].toLowerCase() === 'x' } : { text, checked: null });
      }
      out.push({ kind: 'list', ordered, items });
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length && lines[i].trim() && !/^(```|#{1,3}\s|>|\s*\||\s*([-*]|\d+\.)\s)/.test(lines[i]); i++) {
      para.push(lines[i]);
    }
    out.push({ kind: 'para', text: para.join(' ') });
  }
  return out;
}

export type Inline = { kind: 'text' | 'strong' | 'em' | 'code'; text: string };

export function parseInline(src: string): Inline[] {
  return src
    .split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g)
    .filter(Boolean)
    .map((t) =>
      t.startsWith('**') && t.endsWith('**') && t.length > 4
        ? { kind: 'strong', text: t.slice(2, -2) }
        : t.startsWith('`') && t.endsWith('`') && t.length > 2
          ? { kind: 'code', text: t.slice(1, -1) }
          : t.startsWith('*') && t.endsWith('*') && t.length > 2
            ? { kind: 'em', text: t.slice(1, -1) }
            : { kind: 'text', text: t },
    );
}
