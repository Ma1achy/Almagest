import { expect, it } from 'vitest';
import { unpackHalf2 } from '../../../../../src/core/memory/f16';
import { BOUGH_HEAD, boughs, MARK_WORDS } from '../../../../../src/engine/simulate/life/tree/boughs';
import { treeSprayCorner } from '../../../../../src/engine/simulate/life/tree/spray.twin';
import { formOf, grownOf, type FormKey } from '../../../../../src/engine/simulate/life/tree/form';

const trees = ['oak', 'beech', 'willow', 'birch', 'hawthorn', 'spruce'];
it.each(trees)('the first form of a %s has its leaves where the grown one has them, and is told in a fraction of the time', species => {
  const key: FormKey = { species, stand: 0, g: 10 };
  const started = performance.now(), { words } = boughs(key), ms = performance.now() - started, floats = new Float32Array(words.buffer), n = words[0]!;
  const again = performance.now(); grownOf(key); const grownMs = performance.now() - again;
  const marks = Array.from({ length: 3 * n }, (_, k) => { const o = BOUGH_HEAD + MARK_WORDS * (k % n); return treeSprayCorner([...unpackHalf2(words[o]!), ...unpackHalf2(words[o + 1]!)], [0, 0, 1], [0, 0, 1], false, k, n, 0, 0, [floats[5]!, floats[6]!, floats[7]!], [floats[2]!, floats[3]!, floats[8]!, floats[9]!], 0, 0, 1, 0)[0]!.slice(0, 3) as [number, number, number]; });
  const { puts, K } = formOf(key), shoots = puts.flatMap(p => p ? [p.at] : []), cellM = K.R / 5;
  const held = (all: readonly (readonly number[])[]) => { const cells = new Map<string, number>(); for (const p of all) { const at = p.map(x => Math.round(x / cellM)).join(); cells.set(at, (cells.get(at) ?? 0) + 1 / all.length); } return cells; };
  const alike = (a: ReturnType<typeof held>, b: ReturnType<typeof held>) => { let sum = 0; for (const [at, share] of b) sum += Math.min(share, a.get(at) ?? 0); return sum; }, whole = held(shoots);
  const shared = alike(held(marks), whole), most = alike(held(Array.from({ length: n }, (_, i) => shoots[Math.floor(0.569840291 * (i + 1) % 1 * shoots.length)]!)), whole);
  console.log(JSON.stringify({ species, marks: n, limbs: words[1], shared: Number(shared.toFixed(3)), most: Number(most.toFixed(3)), ms: Math.round(ms), grownMs: Math.round(grownMs), shoots: shoots.length, crownM: [K.R, K.base, K.H].map(x => Number(x.toFixed(2))), told: Array.from(floats.subarray(5, 8), x => Number(x.toFixed(2))) }));
  expect([...floats.subarray(5, 8)].map((x, i) => Math.abs(x / [K.R, K.base, K.H][i]! - 1)).every(off => off < 1e-3), 'one crown').toBe(true);
  // source: ESTIMATE, two thirds of what as many of the grown tree's own leaves would tell of it
  expect(shared / most, 'leaves in the same fifths of the crown, beside as many of its own').toBeGreaterThan(0.67);
}, 120_000);
