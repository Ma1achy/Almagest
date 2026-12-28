import { valueOf } from '../../../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { VtNodeWord } from '../../../../../../src/engine/render/volume/layout';
import { VtPool } from '../../../../../../src/engine/render/volume/tree/pool.gpu';
import { type VtSlot } from '../../../../../../src/engine/render/volume/tree/slots';
import { Ranges } from '../../../../../../src/engine/render/volume/tree/ranges';
import { VtResidency, type VtContent } from '../../../../../../src/engine/render/volume/tree/residency';
import { VtTree } from '../../../../../../src/engine/render/volume/tree/index';
import { simulated } from '../../../../session/device';

afterEach(() => { vi.unstubAllGlobals(); });

const box = (half: number) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as [number, number, number], aabbLo: [-half, -half, -1] as [number, number, number],
  aabbHi: [half, half, 1] as [number, number, number], rootLevel: 0, maxLevel: 6, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
const all: VtContent = { holds: () => true, level: () => 6, full: () => false };

function bricks() {
  const held = new Set<VtSlot>(); let next = 0;
  const pool: VtResidency['pool'] = {
    alloc(group, flat) {
      const slot = { group, slot: next++, sub: 0, flat };
      held.add(slot);
      return slot;
    },
    free(slot) { expect(held.delete(slot)).toBe(true); },
    get dustUsed() { return held.size; },
  };
  return { held, pool };
}

it('hands runs out again, joined with their neighbours', () => {
  const r = new Ranges(), a = r.take(8), b = r.take(8), c = r.take(8);
  expect([a, b, c, r.end]).toEqual([0, 8, 16, 24]);
  r.give(a, 8); r.give(b, 8);
  expect(r.take(12)).toBe(0); expect(r.take(4)).toBe(12); expect(r.take(1)).toBe(24); expect(r.end).toBe(25);
  const s = new Ranges(); s.take(16); s.give(0, 16);
  expect([s.take(8, 1), s.take(1), s.take(7), s.take(4, 30), s.take(5)]).toEqual([1, 0, 9, 30, 16]);
});

it('never gives a dividing node the first node for a child: 0 means none', () => {
  const tree = new VtTree(), { pool, held } = bricks(), res = new VtResidency(tree, pool, 6);
  const see = (i: number, pix: number, frame: number) => res.select(i, all, [{ eye: [.3, .2, .1], pix }], { frame });
  const a = valueOf(tree.addSystem(box(2))), b = valueOf(tree.addSystem(box(3)));
  see(a, .1, 1); see(b, .1, 1);
  const first = [...tree.nodesOf(b)].length, freed = [...tree.nodesOf(a)].length;
  res.drop(a); tree.removeSystem(a);
  const count = tree.count; see(b, .02, 2);
  const nodes = [...tree.nodesOf(b)], divided = nodes.filter(n => tree.word(n, VtNodeWord.child));
  expect(nodes.length).toBeGreaterThan(first); expect(nodes).not.toContain(0); expect(new Set(nodes).size).toBe(nodes.length);
  expect(nodes.filter(n => res.slotOf(n)).length).toBe(held.size);
  for (const n of divided) for (let o = 0; o < 8; o++) expect(tree.word(tree.word(n, VtNodeWord.child) + o, VtNodeWord.levelParent) >>> 8).toBe(n);
  const made = tree.made; see(b, .02, 3); expect(tree.made).toBe(made);
  expect(tree.count - count).toBeLessThan(nodes.length - first); expect(freed).toBeGreaterThan(8);
});

it('hands bricks out as a new pool does once all are free', () => {
  const { device } = simulated(),
    pool = new VtPool(device, { dustSlots: 6 }),
    take = () => Array.from({ length: 5 }, (_, i) => { const s = pool.alloc('dust', i % 2 === 0)!; return [s.slot, s.sub]; });
  const first = take(); pool.clear();
  expect(pool.bytes().dustUsed).toBe(0); expect(take()).toEqual(first);
});

it('fits roots in a released run at capacity without replacing a neighbour', () => {
  const desc = box(2), measure = new VtTree();
  valueOf(measure.addSystem(desc));
  const tree = new VtTree(2 * measure.count);
  const first = valueOf(tree.addSystem(desc)), next = valueOf(tree.addSystem(desc));
  const held = tree.roots[next], count = tree.count;
  expect(tree.addSystem(desc)).toMatchObject({ ok: false, error: { kind: 'room', room: count, requested: measure.count } });
  expect(tree.count).toBe(count);
  tree.removeSystem(first);
  expect(valueOf(tree.addSystem(desc))).toBe(first);
  expect(tree.roots[next]).toBe(held);
  expect(tree.count).toBe(count);
});
