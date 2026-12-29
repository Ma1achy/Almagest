import { expect, it } from 'vitest';
import { substance } from '../../../../../../src/core/physics/matter/substances';
import { LEAF_M } from '../../../../../../src/core/physics/matter/substances/leaves';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { materialProbe } from '../probe';

const table = new MatterTable().words({ channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 });
const layer = materialProbe(6, `
  let slab = thin_layer(substance_row(u32(given[i].x)), given[i].y);
  for (var j = 0u; j < 3u; j++) {
    out[o + j] = slab.back[j];
    out[o + j + 3u] = slab.through[j];
  }`);
function read(name: string, depthM: number) {
  return layer(table, Float32Array.of(substance(name), depthM, 0, 0), 1);
}

it('loses red faster than blue with distance through clear ice', () => {
  const shallow = read('clear ice', .05), deep = read('clear ice', 2);
  expect(deep[3]! / deep[5]!).toBeLessThan(shallow[3]! / shallow[5]!);
  for (let i = 0; i < 3; i++) expect(deep[i]! + deep[i + 3]!).toBeLessThan(1);
});

it('fits the original leaf reflectances at one leaf thickness and transmits green', () => {
  const leaf = read('leaf tissue', LEAF_M);
  for (const [i, target] of [.042, .1, .034].entries()) expect(leaf[i]).toBeCloseTo(target, 4);
  for (const id of ['leaf tissue', 'fern leaf', 'oak leaf']) {
    const values = read(id, LEAF_M);
    for (const start of [0, 3]) expect(values[start + 1], id).toBeGreaterThan(Math.max(values[start]!, values[start + 2]!));
  }
});

it('conserves light through a purely scattering layer and absorbs it inside bubbly ice', () => {
  const scatter = read('fine snow', .02);
  const cloudy = read('bubbly ice', .1);
  for (let i = 0; i < 3; i++) expect(scatter[i]! + scatter[i + 3]!).toBeCloseTo(1, 6);
  expect(cloudy[0]! + cloudy[3]!).toBeLessThan(cloudy[2]! + cloudy[5]!);
});

it('leaves diffuse return to inclusions in ice and passes the background through clear regions', () => {
  const clear = read('bubble-free ice', .6), bubbly = read('bubbly ice', .6);
  for (let i = 0; i < 3; i++) {
    expect(clear[i]).toBe(0);
    expect(clear[i + 3]).toBeGreaterThan(bubbly[i + 3]!);
  }
});
