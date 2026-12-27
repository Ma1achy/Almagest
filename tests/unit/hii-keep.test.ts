// A galaxy that stays when the scene changes keeps the maps of its regions, and what the card found of their fronts.
import { expect, it } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { HII_TABLE_ROWS, hiiScene, VtHii } from '../../src/kinds/nebula/hii-gpu';
import type { HiiScene } from '../../src/engine/volume/hii-scene';
import { HiiRows, VT_HII_ROWS } from '../../src/engine/volume/layout';
import { madeUpGpu } from './made-up-gpu';

it('keeps the maps and fronts of a galaxy that stays, wherever its rows and number go, and builds none of them again', async () => {
  const g = (seed: number) => ({ ctx: generateProceduralSplats({ ...findScenario('milky_way')!.params, seed }).structureCtx!, kept: 1 }), a = g(101), b = g(202), FIRST = 10;
  const { device } = madeUpGpu(), hii = new VtHii(device, {} as GPUBindGroupLayout), tables = device.createBuffer({ label: 'tables', size: 16 * (FIRST + HII_TABLE_ROWS), usage: 0 });
  await hii.ready;
  const f32 = () => new Float32Array((tables as unknown as { thing: { bytes: Uint8Array<ArrayBuffer> } }).thing.bytes.buffer), row = (s: HiiScene, r: HiiScene['regions'][number]) => 4 * (s.firstRow + VT_HII_ROWS * r.row);
  const put = (s: HiiScene) => () => { device.queue.writeBuffer(tables, 16 * FIRST, new Float32Array(4 * HII_TABLE_ROWS)); device.queue.writeBuffer(tables, 16 * FIRST, s.rows as Float32Array<ArrayBuffer>); };
  const one = hiiScene([a], FIRST); hii.setScene(one, tables, put(one));
  const sun: [number, number, number] = [-1.7, .01, .004], enc = Object.assign(device.createCommandEncoder(), { copyBufferToTexture() {} });
  for (let i = 0; i < 200 && (hii.encode(enc, { entries: [] } as unknown as GPUBindGroup, tables, [sun], 1e-3) || hii.waiting); i++);
  const held = one.regions.filter(r => r.slot).map(r => ({ id: r.c.id, slot: r.slot!, map: r.map }));
  expect(held.length).toBeGreaterThan(20);
  // What only the card knows of each front.
  one.regions.filter(r => r.slot).forEach((r, i) => { f32().set([1000 + i, .5, .25, 2000 + i], row(one, r) + HiiRows.float('front')); });
  const found = new Map(one.regions.filter(r => r.slot).map((r, i) => [r.c.id, 1000 + i]));

  // Another galaxy comes in before it: it is number 1 now, and its regions have other rows.
  const two = hiiScene([b, a], FIRST); hii.setScene(two, tables, put(two), [undefined, 0]);
  const mine = two.regions.filter(r => r.system === 1 && found.has(r.c.id));
  expect(mine.map(r => ({ id: r.c.id, slot: r.slot, map: r.map })).sort((x, y) => x.id < y.id ? -1 : 1)).toEqual(held.sort((x, y) => x.id < y.id ? -1 : 1));
  for (const r of mine) {
    const o = row(two, r), t = f32();
    expect([...t.subarray(o + HiiRows.float('front'), o + HiiRows.float('front') + 4)]).toEqual([found.get(r.c.id), .5, .25, found.get(r.c.id)! + 1000]);
    expect(r.slot!.region).toBe(r); expect(t[o + HiiRows.float('map', 'x')] === r.slot!.x || new Uint32Array(t.buffer)[o + HiiRows.float('map', 'x')] === r.slot!.x).toBe(true);
  }
  expect(two.regions.filter(r => r.system === 0 && r.slot)).toEqual([]);
  // The same view: nothing of it is built again.
  const maps = new Map(mine.map(r => [r.c.id, r.map])); hii.encode(enc, { entries: [] } as unknown as GPUBindGroup, tables, [[30, 0, 0], sun], 1e-3);
  expect(mine.every(r => r.map === maps.get(r.c.id))).toBe(true);

  // A galaxy that is another one now keeps nothing.
  const other = hiiScene([a], FIRST); hii.setScene(other, tables, put(other), [undefined]);
  expect(other.regions.filter(r => r.slot)).toEqual([]);
}, 90000);
