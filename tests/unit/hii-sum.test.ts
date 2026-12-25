// The stored light of the regions, when one of two galaxies leaves the tree.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { VtSum, type SumRegion } from '../../src/photometric/volume/hii-sum';
import { VtNodeWord } from '../../src/photometric/volume/layout';
import type { VtTiles } from '../../src/photometric/volume/tiles';
import { VtTree } from '../../src/photometric/volume/tree';
import { madeUpGpu } from './made-up-gpu';

beforeEach(() => { vi.stubGlobal('__sum', true); });
afterEach(() => { vi.unstubAllGlobals(); });

const box = { rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0] as [number, number, number], aabbLo: [-2, -2, -1] as [number, number, number],
  aabbHi: [2, 2, 1] as [number, number, number], rootLevel: 0, maxLevel: 6, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 };
const region = (system: number, row: number, x: number): SumRegion => ({ row, centre: [x, .1, 0], pc: 1000, system, front: 100, lit: 260, own: 100, giantAt: [0, 0, 0], giant: 0, giantScale: 50, light: 1, map: 1 });

async function scene() {
  const dev = madeUpGpu().device, sum = new VtSum(dev, {} as GPUBindGroupLayout, { room() {}, texture: {} } as unknown as VtTiles), tree = new VtTree();
  await sum.ready;
  for (let i = 0; i < 2; i++) tree.addSystem(box);
  let fills = 0;
  const pass = { setPipeline() {}, setBindGroup() {}, dispatchWorkgroups(n: number) { fills += n; }, end() {} };
  const enc = { beginComputePass: () => pass, copyBufferToTexture() {} } as unknown as GPUCommandEncoder, tables = dev.createBuffer({ size: 4e6, usage: 0 });
  const regions = [region(0, 0, .5), region(0, 5, -.6), region(1, 10, .5), region(1, 15, -.6)];
  const frame = (list: SumRegion[], sinceS = Infinity) => sum.encode(enc, {} as GPUBindGroup, tree, tables, list, () => 0, () => 200, sinceS);
  const words = (i: number) => [...tree.nodesOf(i)].map(n => [n, tree.word(n, VtNodeWord.sum), tree.word(n, VtNodeWord.sumNext), tree.word(n, VtNodeWord.sumBelow)]);
  return { sum, tree, regions, frame, words, fills: () => fills };
}
const bricks = (w: number[][], at: number) => w.filter(x => x[at]).length;

it('gives back the bricks of a galaxy that leaves, and keeps those of the other without filling them again', async () => {
  const { sum, tree, regions, frame, words, fills } = await scene();
  for (let i = 0; i < 200 && (frame(regions) || sum.busy); i++);
  const one = words(1), all = sum.bricks().held, made = fills();
  expect(sum.busy).toBe(false); expect(bricks(one, 1)).toBeGreaterThan(0); expect(all).toBe(bricks(words(0), 1) + bricks(one, 1));
  sum.leave(tree, 0); tree.removeSystem(0);
  expect(sum.bricks().held).toBe(bricks(one, 1));
  for (let i = 0; i < 5; i++) expect(frame(regions.slice(2))).toBe(false);
  expect(words(1)).toEqual(one); expect(fills()).toBe(made); expect(sum.busy).toBe(false);
});

it('lets a galaxy go while a new set is being made or handed over', async () => {
  for (const frames of [1, 40]) {
    const { sum, tree, regions, frame, words } = await scene();
    for (let i = 0; i < frames; i++) frame(regions, .01);
    expect(sum.busy).toBe(true);
    sum.leave(tree, 0); tree.removeSystem(0);
    for (let i = 0; i < 400 && (frame(regions.slice(2), .01) || sum.busy); i++);
    expect(sum.busy).toBe(false); expect(bricks(words(1), 1)).toBeGreaterThan(0); expect(sum.bricks().held).toBe(bricks(words(1), 1));
  }
});

it('leaves no node that names a sum when another scene comes into the tree, also in the middle of a hand-over', async () => {
  for (const frames of [1, 40, 200]) {
    const { sum, tree, regions, frame, words } = await scene();
    for (let i = 0; i < frames; i++) frame(regions, .01);
    sum.release(tree);
    expect([...words(0), ...words(1)].filter(w => w[1] || w[2] || w[3])).toEqual([]); expect(sum.bricks().held).toBe(0); expect(sum.busy).toBe(false);
  }
});
