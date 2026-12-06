import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBlocks, parseInline } from './markdown.ts';

test('parses the block subset fixtures use', () => {
  const b = parseBlocks('# T\n\nPara **b**\nline 2\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n> quote\n\n```\ncode\n```');
  assert.deepEqual(b.map((x) => x.kind), ['heading', 'para', 'table', 'list', 'quote', 'code']);
  assert.deepEqual(b[2], { kind: 'table', head: ['a', 'b'], rows: [['1', '2']] });
  assert.deepEqual(b[3], { kind: 'list', ordered: false, items: [{ text: 'done', checked: true }, { text: 'todo', checked: false }] });
});

test('half-streamed input still parses', () => {
  assert.deepEqual(parseBlocks('```\nunclosed'), [{ kind: 'code', text: 'unclosed' }]);
  assert.deepEqual(parseBlocks('| a |'), [{ kind: 'table', head: ['a'], rows: [] }]);
  assert.deepEqual(parseInline('so **unfin'), [{ kind: 'text', text: 'so **unfin' }]);
});

test('inline marks', () => {
  assert.deepEqual(parseInline('a **b** `c` *d*').map((x) => x.kind), ['text', 'strong', 'text', 'code', 'text', 'em']);
});
