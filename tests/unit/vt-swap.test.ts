// Another scene is shown: galaxies that are in both keep what they have on the card, and nothing of those that left can be read.
import { expect, it, vi } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { VT_NODE_WORDS, VtNodeWord } from '../../src/photometric/volume/layout';
import { VT_IDENTITY } from '../../src/photometric/volume/placement';
import type { VtContent } from '../../src/photometric/volume/residency';
import type { VtBuilt, VtScene, VtSceneInput } from '../../src/photometric/volume/scene';
import { buildScene, staying } from '../../src/photometric/volume/scene-build';
import { uploadNodes } from '../../src/photometric/volume/scene-upload';
import type { Starlight } from '../../src/photometric/volume/starlight';
import { VtStore } from '../../src/photometric/volume/store';
import type { VtSystemDesc } from '../../src/photometric/volume/tree';
import { madeUpGpu } from './made-up-gpu';

const all: VtContent = { holds: () => true, level: () => 6, full: () => false }, half: Record<string, number> = { a: 2, b: 3, c: 4 };
const desc = (k: string, x = 0): VtSystemDesc => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [x, 0, 0], aabbLo: [-half[k]!, -half[k]!, -1], aabbHi: [half[k]!, half[k]!, 1], rootLevel: 0, maxLevel: 6, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
/** A store with a card that holds nodes, and scenes named by the letters of their galaxies. */
function stage() {
  const store = new VtStore(madeUpGpu().device, { dustSlots: 768 }), words = new Uint32Array(VT_NODE_WORDS * 65536);
  const queue = { writeBuffer: (_: unknown, at: number, d: Uint32Array, from: number, n: number) => { words.set(d.subarray(from, from + n), at / 4); } } as unknown as GPUQueue;
  let shown: VtScene | null = null, frame = 0;
  const make = (names: string, x = 0) => ({ keys: [...names], from: shown, stays: staying([...names], shown?.keys ?? []), gas: { destroy: vi.fn() }, maxLevel: 6, systems: [...names].map(k => ({ desc: desc(k, x) })) }) as unknown as VtBuilt;
  const show = (s: VtBuilt | null) => shown = store.show(s);
  /** A frame: the bricks it fills, by galaxy. The card marks each as filled. */
  const see = () => { frame++; const jobs = shown!.keys.map((_, i) => store.res!.select(i, all, [{ eye: [.3, .2, .1], pix: .05 }], { frame })); uploadNodes(queue, null!, store.tree!); return jobs; };
  /** What the card holds of a galaxy, by the place of each node. */
  const card = (i: number) => new Map([...store.tree!.nodesOf(i)].map(n => [store.tree!.cell(n).join() + '/' + store.tree!.level(n), n]));
  return { store, words, make, show, see, card };
}
const record = (w: Uint32Array, n: number) => [...w.subarray(n * VT_NODE_WORDS, (n + 1) * VT_NODE_WORDS)];

it('knows which galaxies are in both scenes, each once', () => {
  expect(staying(['a', 'b'], ['b', 'a'])).toEqual([1, 0]);
  expect(staying(['a', 'a', 'a'], ['a', 'c', 'a'])).toEqual([0, undefined, 2]);
  expect(staying(['a', 'a'], ['c', 'a'])).toEqual([undefined, 1]);
  expect(staying(['c', 'a', 'a'], ['a', 'a'])).toEqual([undefined, 1, 0]);
  expect(staying(['', 'a'], ['', 'b'])).toEqual([undefined, undefined]);
});

it('writes nothing to a galaxy that stays, whatever its number, and fills only the one that comes', () => {
  const { store, words, make, show, see, card } = stage();
  show(make('ab')); see(); see().forEach(j => { expect(j).toEqual([]); });
  const tree = store.tree, b = card(1), before = [...b.values()].map(n => record(words, n)), used = store.pool.bytes().dustUsed;
  show(make('bc', 5));
  expect(store.tree).toBe(tree); expect(card(0)).toEqual(b); expect(store.tree!.systems).toHaveLength(2);
  const [stayed, came] = see();
  expect(stayed).toEqual([]); expect(came!.length).toBeGreaterThan(0);
  expect([...b.values()].map(n => record(words, n))).toEqual(before);
  // It may stand somewhere else now: that is one row, not its bricks.
  expect(store.tree!.systems[0]![12]).toBe(5);
  // No node and no brick has two owners.
  const c = card(1), mine = new Set(b.values()); expect([...c.values()].some(n => mine.has(n))).toBe(false);
  const bricks = [...b.values(), ...c.values()].flatMap(n => store.res!.slotOf(n) ?? []);
  expect(new Set(bricks.map(s => `${s.slot}.${s.sub}`)).size).toBe(bricks.length); expect(used).toBeGreaterThan(0);
});

it('gives a galaxy that left and comes back what it had, and lets nobody read it in between', () => {
  const { store, words, make, show, see, card } = stage();
  const content = (i: number) => new Map([...card(i)].map(([at, n]) => [at, [!!words[n * VT_NODE_WORDS + VtNodeWord.child], !!store.res!.slotOf(n), words[n * VT_NODE_WORDS + VtNodeWord.scaleDust]]]));
  show(make('ab')); const first = see()[0]!.length; const was = content(0), nodes = store.tree!.count, used = store.pool.bytes().dustUsed;
  show(make('b')); see();
  // Everything that can be reached from the roots is b's, and the bricks in use are its own.
  const own = [...card(0).values()]; expect(store.tree!.systems).toHaveLength(1);
  expect(store.pool.bytes().dustUsed).toBe(new Set(own.flatMap(n => store.res!.slotOf(n)?.slot ?? [])).size); expect(store.pool.bytes().dustUsed).toBeLessThan(used);
  show(make('ab')); const jobs = see();
  expect(jobs[0]!.length).toBe(first); expect(jobs[1]).toEqual([]); expect(content(0)).toEqual(was);
  expect(store.tree!.count).toBe(nodes); expect(store.pool.bytes().dustUsed).toBe(used);
  // A brick that is not filled yet does not count as filled, though its place held one before.
  for (const j of jobs[0]!) expect(record(words, j.node)[VtNodeWord.dust]).toBe(j.slot);
});

it('leaves the scene before whole when a galaxy of the next is refused', () => {
  const { store, make, show, see, card } = stage();
  show(make('ab')); see();
  const nodes = [...card(0), ...card(1)], tree = store.tree, gas = store.gas, used = store.pool.bytes().dustUsed, bad = make('bc');
  (bad.systems[1] as { desc: VtSystemDesc }).desc.aabbHi = [NaN, 1, 1];
  expect(() => show(bad)).toThrow(RangeError);
  expect(store.tree).toBe(tree); expect(store.gas).toBe(gas); expect(store.pool.bytes().dustUsed).toBe(used); expect([...card(0), ...card(1)]).toEqual(nodes);
});

it('makes all anew where the scene was made beside another one than is shown', () => {
  const { store, make, show, see } = stage();
  show(make('ab')); see(); const late = make('bc'); show(make('a')); see();
  const tree = store.tree; show(late);
  expect(store.tree).not.toBe(tree); expect(see().every(j => j.length > 0)).toBe(true);
});

it('makes the gas of a galaxy that comes only, and takes the rest from the scene that is shown', async () => {
  const { device } = madeUpGpu(), store = new VtStore(device, { dustSlots: 768 }), made: string[] = [];
  const params = findScenario('milky_way')!.params, a = buildGalaxyStructureContext(params, true), b = buildGalaxyStructureContext({ ...params, seed: 77 }, true);
  const light = { fill: async () => ({ glow: [], destroy() {} }) } as unknown as Starlight, vol = new Float32Array(256);
  let shown: VtScene | null = null;
  const build = (ctxs: (typeof a)[], ism: VtSceneInput['ism'] = {}, from = shown) => buildScene(device, store, light, { key: String(made.length), galaxies: ctxs.map(ctx => ({ ctx, place: VT_IDENTITY })), kpcPerUnit: 4.6, vol, ism }, () => false, () => true, () => {}, from);
  shown = store.show(await build([a, b]))!; const layer = store.gas!.layers;
  // Copies, as the worker sends them, in another order.
  const next = (await build([structuredClone(b), structuredClone(a)]))!;
  expect(next.stays).toEqual([1, 0]); expect(next.gas.layers[0]).toBe(layer[1]); expect(next.gas.layers[1]).toBe(layer[0]); expect(store.gas!.layers).toBe(layer);
  // Another medium: other bricks. A galaxy is the same alone and among others. And nothing is kept where the card is in doubt.
  expect((await build([a, b], { alfvenMach: 9 }))!.stays).toEqual([undefined, undefined]);
  expect((await build([b]))!.stays).toEqual([1]);
  expect((await build([a, b], {}, null))!.stays).toEqual([undefined, undefined]);
}, 110000);
