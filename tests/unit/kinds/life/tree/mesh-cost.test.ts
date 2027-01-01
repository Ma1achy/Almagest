import { expect, it } from 'vitest';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { treeAt } from '../../../../../src/engine/simulate/life/tree/record';
import { formOf, gathered, leafForms, leaves, timber } from '../../../../../src/engine/simulate/life/tree/form';
import { leafArea } from '../../../../../src/makers/life/flora/grow';
import { redDeer, living, someDeer } from '../../../../../src/kinds/life/red-deer/world';
import { skin, tufts } from '../../../../../src/makers/life/fauna/mesh';
import { build, laidBuilding, cottage } from '../../../../../src/kinds/built/masonry/world';
import { madeBytes } from '../../../../../src/engine/run/jobs/queue';
import { pictures, switchSize } from '../../../../../tools/measure/kinds/mesh-pictures';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import type { Made } from '../../../../../src/makers/shared/records/things';
import { onSite } from '../../../../../src/engine/run/things/scene';

const form = { species: 'oak', stand: 1, g: 10 };
const oak = treeAt(1, onSite(0, [0, 0, 0], 0).place, form, 1, .5);
const cases: [AnyKind, object][] = [[tree, oak.data], [redDeer, { form: living('hind', false, 9.81), size: 1 }], [laidBuilding, cottage(7)]];

function sameMesh(a: Made, b: Made) {
  for (const key of ['words', 'index'] as const) {
    const bytes = (v: Uint32Array) => Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    expect(bytes(a[key]).equals(bytes(b[key])), key).toBe(true);
  }
}

it('shows the whole form when the one-pixel switch is larger than a comparison cell', () => {
  const big = switchSize(25, .01);
  expect(big.side).toBe(2500);
  expect(Math.ceil(big.side / big.shrink)).toBeLessThanOrEqual(288);
  expect(switchSize(1, .01).zoom).toBe(2);
});

it('keeps the actual shoots’ area-weighted skylight when the crown is thinned', () => {
  const f = formOf(form), seen = 2, areaM2 = leafArea(f.S);
  const litM2 = f.puts.reduce((sum, p, i) => sum + (p ? areaM2 * p.size ** 2 * Math.min(1, seen * f.sky[4 * i]!) * p.lit : 0), 0);
  const { puts, all } = gathered(form, 600, seen);
  expect(puts.reduce((n, p) => n + p.size ** 2, 0)).toBeCloseTo(all, 8);
  expect(puts.reduce((n, p) => n + p.size ** 2 * p.lit, 0)).toBeCloseTo(litM2, 8);
});

it.each(cases.map(([k, r]) => [k.id, k, r] as const))('measures time and storage of %s', async (_, k, data) => {
  let elapsedMs = 0;
  let bytes = 0;
  const results = new Map<string, Made>();
  const level = k.levels.at(-1)!;
  const near = new Set([level, ...level.more ?? []].map(m => m.needs?.job));
  for (const job of Object.keys(k.jobs!).sort((a, b) => Number(near.has(b)) - Number(near.has(a)))) {
    await new Promise<void>(resolve => setImmediate(resolve));
    const start = performance.now();
    const j = k.jobs![job]!, m = j.run(j.of?.(data) ?? data);
    elapsedMs += performance.now() - start;
    bytes += madeBytes(m);
    console.log(job, m.index.length / 3, madeBytes(m), m.error?.lengthM, m.error?.projectedM, m.error?.appearanceM);
    results.set(job, m);
  }
  console.log(k.id, elapsedMs, bytes);
  if (k === tree) {
    const shoots = leafForms(form, 7);
    expect(leafForms({ ...form, stand: 2 }, 7)).toBe(shoots);
    expect(leafForms({ ...form, bare: .5 }, 7)).not.toBe(shoots);
    expect(results.get('leaves7')!.words.buffer).not.toBe(shoots.words.buffer);
    sameMesh(results.get('wood7')!, timber(form, 7));
    sameMesh(results.get('leaves7')!, leaves(form, 7));
  }
  if (k === laidBuilding) sameMesh(results.get('laid')!, build(cottage(7), true));
  if (k === redDeer) {
    const item = someDeer(1, oak.place, 'hind', 0);
    sameMesh(results.get('skin4')!, skin(item.data.form, { fine: 3, splits: 1, tufts: 0 }));
    sameMesh(results.get('tufts')!, tufts(item.data.form, { fine: 3, splits: 0, tufts: 20000 }));
    expect(results.get('tufts')!.error!.omittedM).toBeGreaterThan(0);
    expect(results.get('skin1')!.index.length).toBeLessThan(results.get('skin2')!.index.length);
  }
  if (process.env.MESH_PICTURES) pictures('out', k.id, results, oak.data.tallM);
  expect([...results.values()].filter(m => m.index.length).every(m => m.error && Number.isFinite(m.error.lengthM))).toBe(true);
  expect(bytes).toBeLessThan(16 * 2 ** 20);
});
