import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import front from '../../../../../../src/kinds/cosmos/nebula/shaders/hii-front.wgsl?raw';
import marchOnly from '../../../../../../src/kinds/cosmos/nebula/hii/march.wgsl?raw';
import { meanFront, shareFronts, type HiiCluster } from '../../../../../../src/makers/cosmos/galaxy/scene/regions/hii-clusters';

const march = front + marchOnly;
const fn = (name: string) => { const i = march.indexOf(`fn ${name}(`); return march.slice(i, march.indexOf('\n}', i) + 2); };

it('averages a region\'s light along a ray exactly: cells add up to the whole, and to nothing past its reach', () => {
  const cells = 12, reach = 300, near = 40, b = [5, 60, 280];
  const code = `@group(0) @binding(0) var<storage, read_write> out: array<f32>;
${fn('hii_taper')}\n${fn('hii_chord')}
@compute @workgroup_size(1) fn main() {
${b.map((x, k) => Array.from({ length: cells + 1 }, (_, i) => {
    const [s0, s1] = i < cells ? [-400 + 800 * i / cells, -400 + 800 * (i + 1) / cells] : [-1000, 1000];
    return `out[${k * (cells + 1) + i}] = hii_chord(${s0.toFixed(4)}, ${s1.toFixed(4)}, ${(x * x).toFixed(1)}, ${(reach ** 2).toFixed(1)}, ${(reach ** 2).toFixed(1)}) - hii_chord(${s0.toFixed(4)}, ${s1.toFixed(4)}, ${(x * x).toFixed(1)}, ${(near ** 2).toFixed(1)}, ${(reach ** 2).toFixed(1)});`;
  }).join('\n')).join('\n')}
}`;
  const out = new Float32Array(b.length * (cells + 1));
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out] });
  b.forEach((x, k) => {
    const row = Array.from(out.subarray(k * (cells + 1), (k + 1) * (cells + 1))), all = row.pop()!;
    let sum = 0;
    for (let s = -400; s < 400; s += .1) { const r2 = x * x + (s + .05) ** 2; if (r2 > near ** 2 && r2 < reach ** 2) sum += (1 - r2 / reach ** 2) ** 2 / r2 * .1; }
    expect(row.reduce((a, v) => a + v, 0)).toBeCloseTo(all, 5);
    expect(Math.abs(all / sum - 1)).toBeLessThan(.02);
    expect(row[0]).toBe(0);
  });
});

it('merges only clusters inside a brighter one\'s front, whatever the order of the list', () => {
  const make = () => Array.from({ length: 60 }, (_, i) => ({ key: i, others: [], q: i < 30 ? 5e49 : 1e49 * (1 + i % 7), massMsun: 1000, ageMyr: 1 + i % 3, id: `${i}`,
    centre: [0, 1, 2].map(a => 120 * ((Math.sin(12.9898 * (3 * i + a)) * 43758.5453) % 1)) }) as unknown as HiiCluster);
  const shape = (list: HiiCluster[]) => shareFronts(list, 1).map(r => [r.key, ...r.others.map(o => o.key)].join());
  const one = shape(make());
  expect(shape(make().reverse())).toEqual(one);
  expect(shape(make().sort((a, b) => Math.sin(a.key * 7.3) - Math.sin(b.key * 7.3)))).toEqual(one);
  const regions = shareFronts(make(), 1);
  expect(regions.length).toBeLessThan(60);
  expect(regions.reduce((a, r) => a + r.q, 0)).toBeCloseTo(make().reduce((a, c) => a + c.q, 0), -45);
  for (const r of regions) for (const o of r.others) expect(Math.hypot(...o.centre.map((x, a) => x - r.centre[a]!))).toBeLessThan(1.05 * meanFront(r));
});
