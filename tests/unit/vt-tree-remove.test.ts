// A galaxy leaves the one tree: its nodes and bricks go to the next, and nothing of the others changes.
import { expect, it } from 'vitest';
import { VT_NODE_WORDS, VtNodeWord } from '../../src/photometric/volume/layout';
import { VtPool, type VtSlot } from '../../src/photometric/volume/pool';
import { Ranges } from '../../src/photometric/volume/ranges';
import { VtResidency, type VtContent } from '../../src/photometric/volume/residency';
import { uploadNodes } from '../../src/photometric/volume/scene-upload';
import { VtTree } from '../../src/photometric/volume/tree';
import { madeUpGpu } from './made-up-gpu';

const box = (half: number) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as [number, number, number], aabbLo: [-half, -half, -1] as [number, number, number],
  aabbHi: [half, half, 1] as [number, number, number], rootLevel: 0, maxLevel: 6, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
const all: VtContent = { holds: () => true, level: () => 6, full: () => false };
/** A pool of bricks that only counts them. */
function bricks() {
  const held = new Set<VtSlot>(); let next = 0;
  return { held, pool: { alloc: (_: string, flat: boolean) => { const s = { slot: next++, sub: 0, flat } as unknown as VtSlot; held.add(s); return s; }, free: (s: VtSlot) => { expect(held.delete(s)).toBe(true); } } as unknown as VtPool };
}
/** The nodes as the card holds them. */
function card() {
  const words = new Uint32Array(VT_NODE_WORDS * 65536);
  return { words, queue: { writeBuffer: (_: unknown, at: number, d: Uint32Array, from: number, n: number) => { words.set(d.subarray(from, from + n), at / 4); } } as unknown as GPUQueue };
}

it('hands runs out again, joined with their neighbours', () => {
  const r = new Ranges(), a = r.take(8), b = r.take(8), c = r.take(8);
  expect([a, b, c, r.end]).toEqual([0, 8, 16, 24]);
  r.give(a, 8); r.give(b, 8);
  expect(r.take(12)).toBe(0); expect(r.take(4)).toBe(12); expect(r.take(1)).toBe(24); expect(r.end).toBe(25);
  const s = new Ranges(); s.take(16); s.give(0, 16);
  expect([s.take(8, 1), s.take(1), s.take(7), s.take(4, 30), s.take(5)]).toEqual([1, 0, 9, 30, 16]);
});

it('gives the nodes and bricks of a removed galaxy to the next, and leaves the others as they are', () => {
  const tree = new VtTree(), { pool, held } = bricks(), res = new VtResidency(tree, pool, 6), gpu = card();
  const see = (i: number, frame: number) => res.select(i, all, [{ eye: [.3, .2, .1], pix: .02 }], { frame });
  const a = tree.addSystem(box(2)), b = tree.addSystem(box(3));
  see(a, 1); see(b, 1);
  // Children that only the stored sum reads belong to the galaxy too.
  const leaf = [...tree.nodesOf(a)].find(n => !tree.word(n, VtNodeWord.child))!; tree.splitSum(leaf);
  uploadNodes(gpu.queue, null!, tree);
  const nodesOf = (i: number) => [...tree.nodesOf(i)].sort((x, y) => x - y), words = (n: number[]) => n.map(x => [...tree.nodes.subarray(x * VT_NODE_WORDS, (x + 1) * VT_NODE_WORDS)]);
  const kept = nodesOf(b), before = words(kept), count = tree.count, was = nodesOf(a);
  expect(new Set([...was, ...kept]).size).toBe(count);
  res.drop(a); tree.removeSystem(a);
  expect(held.size).toBe(kept.filter(n => res.slotOf(n)).length); expect(nodesOf(a)).toEqual([]);

  const made = tree.made, again = tree.addSystem(box(2)); see(again, 2);
  expect(again).toBe(a); expect(tree.count).toBe(count); expect(tree.made).toBeGreaterThan(made);
  expect(nodesOf(again).every(n => was.includes(n))).toBe(true);
  expect(nodesOf(b)).toEqual(kept); expect(words(kept)).toEqual(before);
  // The card has the new galaxy's nodes, not what stood there before.
  uploadNodes(gpu.queue, null!, tree);
  for (const n of [...nodesOf(again), ...kept]) expect([...gpu.words.subarray(n * VT_NODE_WORDS, (n + 1) * VT_NODE_WORDS)]).toEqual(words([n])[0]);
  expect(tree.renewed.size + tree.dirty.size).toBe(0);
});

it('never gives a dividing node the first node for a child: 0 means none', () => {
  const tree = new VtTree(), { pool, held } = bricks(), res = new VtResidency(tree, pool, 6);
  const see = (i: number, pix: number, frame: number) => res.select(i, all, [{ eye: [.3, .2, .1], pix }], { frame });
  const a = tree.addSystem(box(2)), b = tree.addSystem(box(3));
  see(a, .1, 1); see(b, .1, 1);
  const first = [...tree.nodesOf(b)].length, freed = [...tree.nodesOf(a)].length;
  res.drop(a); tree.removeSystem(a);
  // The other galaxy divides while the place is free.
  const count = tree.count; see(b, .02, 2);
  const nodes = [...tree.nodesOf(b)], divided = nodes.filter(n => tree.word(n, VtNodeWord.child));
  expect(nodes.length).toBeGreaterThan(first); expect(nodes).not.toContain(0); expect(new Set(nodes).size).toBe(nodes.length);
  // Every node with a brick is found, and each but the roots has a parent that names it.
  expect(nodes.filter(n => res.slotOf(n)).length).toBe(held.size);
  for (const n of divided) for (let o = 0; o < 8; o++) expect(tree.word(tree.word(n, VtNodeWord.child) + o, VtNodeWord.levelParent) >>> 8).toBe(n);
  // Seen again from the same place, nothing is divided anew; and the free run was used, but for its first node.
  const made = tree.made; see(b, .02, 3); expect(tree.made).toBe(made);
  expect(tree.count - count).toBeLessThan(nodes.length - first); expect(freed).toBeGreaterThan(8);
});

it('hands bricks out as a new pool does once all are free', () => {
  const { device } = madeUpGpu(), pool = new VtPool(device, { dustSlots: 6 }), take = () => Array.from({ length: 5 }, (_, i) => { const s = pool.alloc('dust', i % 2 === 0)!; return [s.slot, s.sub]; });
  const first = take(); pool.clear();
  expect(pool.bytes().dustUsed).toBe(0); expect(take()).toEqual(first);
});
