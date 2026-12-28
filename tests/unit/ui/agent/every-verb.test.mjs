import { existsSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { verbs } from '../../../../src/ui/verbs.mjs';
import { examples, judged } from '../../../../tools/cli/inspect/every-verb.mjs';
import { effects } from '../../../../tools/cli/inspect/verb-effects.mjs';
import { verbVisit } from '../../../../tools/cli/inspect/verb-visit.mjs';
import { mcp } from '../../../../tools/cli/mcp.mjs';

it('has one example and a specific effect test for every registered verb', () => {
  const names = verbs.map(v => v.name).sort();
  for (const on of ['twin','screen','soft','chip']) {
    const calls = examples(on);
    expect(calls.map(words => words[0]).sort()).toEqual(names);
    expect(calls.at(-1)).toEqual(['close']);
  }
  expect(Object.keys(effects).sort()).toEqual(names);
});

it('rejects a stale setting, a wrong unit, a moved visitor, a false sum and an absent file', () => {
  const set = { unit: 'degrees', before: 45, after: 40 };
  expect(judged('set', set, { pose: { fovYDeg: 45 } }).holds).toBe(false);
  expect(judged('set', { ...set, unit: 'radians' }, { pose: { fovYDeg: 40 } }).holds).toBe(false);
  expect(judged('set', set, { pose: { fovYDeg: 40 } }).holds).toBe(true);
  const hunt = { state: 'done', checked: 1, matches: [{ address: '7/0/0/0', facts: { worstRatio: 1 } }] };
  expect(judged('hunt', hunt, { from: { x: 1 }, to: { x: 2 } }).holds).toBe(false);
  const pixel = { x: 160, y: 120, screenRgb8: [4,5,6], differenceRgb8: [0,0,0], parts: [{ sent: [4,4,6] }] };
  expect(judged('pixel', pixel, { on: 'chip' }).holds).toBe(false);
  expect(judged('look', { out: 'absent.png' }, {}).holds).toBe(false);
  expect(judged('proof', { rows: [{ name: 'seam', verdict: 'fails', evidence: {} }] }, {}).holds).toBe(false);
  expect(judged('proof', { rows: [{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }] }, {}).holds).toBe(true);
  expect(judged('record', { agrees: true, frames: 1 }, {}).holds).toBe(false);
  expect(judged('minerals', { body:'A', minerals:{ a:.6, b:.2 } }, {}).holds).toBe(false);
  expect(judged('life', { energyWm2:{ producer:1, eater:0, hunter:0, decomposer:0 }, kinds:[] }, {}).holds).toBe(true);
});

it('reads a bare page picture through MCP and refuses a file outside that visit', async () => {
  const picture = Buffer.alloc(70000, 5);
  let temp;
  const server = mcp({ launch: async () => ({
    info: { page: 'bare' }, close() {},
    run({ flags }) {
      temp = flags.out;
      expect(temp).toMatch(/^\.almagest-.*\.png$/);
      writeFileSync(temp, picture, { flag: 'wx' });
      return { out: temp };
    },
  }) });
  const visit = verbVisit(server);
  try {
    await visit.start();
    await visit.call('open', { on:'twin' });
    const response = await visit.call('look');
    expect(response.ok).toBe(true);
    expect(existsSync(temp)).toBe(false);
    const read = await visit.bytes(response.data.artifact.file);
    expect(read.ok && read.value.equals(picture)).toBe(true);
    expect((await visit.bytes('absent.png')).ok).toBe(false);
  } finally { await server.close(); }
});
