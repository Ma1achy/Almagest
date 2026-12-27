import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import cull from '../../../src/engine/points/shaders/tile-cull-count.wgsl?raw';
import types from '../../../src/engine/points/shaders/splat-types.wgsl?raw';
import { Word } from '../../../src/makers/galaxy/types';
import type { Vec3 } from '../../../src/universe/interface';
import { pointRecords, shares, type PointFrame } from '../../../src/engine/points/galaxies';
import { dimming, skyTable, spectrumAt, type View } from '../../../src/universe/sky';
import { fluxOf, galaxyAt } from '../universe-fixtures';

const BASE = 5000, WAVES = [.65, .55, .45], NONE = new Set<string>();
const AXES: [Vec3, Vec3, Vec3] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]], frame: PointFrame = { axes: AXES, middle: [3, -2, 5], unitMpc: .0047, reach2: 22000 ** 2 };
const view = (focal: number): View => ({ width: 640, height: 400, focal, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], axes: AXES, eye: [3, -2, 5] });
const ahead = (mpc: number, key = '9/0/0/0/0', z = 0) => galaxyAt([3 - mpc, -2 + .001 * mpc, 5], key, { z });

it('keeps a galaxy\'s light and colours while it grows from a point to a disc', () => {
  const g = ahead(300, undefined, .07), d = Math.hypot(300, .3), want = WAVES.map(um => spectrumAt(g, um / 1.07) * dimming(d, .07));
  const record = pointRecords([g], WAVES, frame), way = Math.hypot(record[0]!, record[1]!, record[2]!);
  const code = `@group(0) @binding(0) var<storage, read_write> out: array<f32>;\n@group(0) @binding(1) var<storage, read> r: array<u32>;
${types.match(/fn softplus_f32[\s\S]*?\n\}/)![0]}\n${cull.match(/fn galaxy_flux[^\n]*/)![0]}
@compute @workgroup_size(1) fn main() { let f = galaxy_flux(bitcast<f32>(r[${Word.log_amp}]), vec4f(unpack2x16float(r[${Word.spec01}]), unpack2x16float(r[${Word.spec23}]))); out[0] = f.x; out[1] = f.y; out[2] = f.z; }`;
  const out = new Float32Array(3); new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [out, new Uint32Array(record.buffer)] });
  let points = 0, rows = 0, both = 0;
  for (let focal = 2000; focal < 120000; focal *= 1.1) {
    const w = shares([g], null, NONE, [3, -2, 5], focal), { data } = skyTable(view(focal), [g], WAVES, BASE, NONE, 10, w.rows), row = w.rows[0]! > 0 ? fluxOf(data, BASE) : [0, 0, 0];
    want.forEach((f, c) => expect((out[c]! * frame.reach2 / way ** 2 * w.points[0]! + row[c]!) / f).toBeCloseTo(1, 1.8));
    if (w.points[0] === 1) points++; else if (w.rows[0] === 1) rows++; else both++;
  }
  expect(Math.min(points, rows, both)).toBeGreaterThan(1);
});
