// Far galaxies as points (engine/points/galaxies.ts): the same light, from the same place, as rows of the sky.
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import cull from '../../src/engine/points/shaders/tile-cull-count.wgsl?raw';
import types from '../../src/engine/points/shaders/point-types.wgsl?raw';
import { metaArchetype, metaProvenance } from '../../src/generated/abi';
import { POINT_WORDS as STRIDE, POINT_PRECISE, SourceArchetype, PointWord as Word } from '../../src/makers/galaxy/types';
import type { Vec3 } from '../../src/universe/interface';
import { asPoint, FAMILY_GALAXY, OF_THE_SKY, pointRecords, shares, type PointFrame } from '../../src/engine/points/galaxies';
import { dimming, skyTable, spectrumAt, type View } from '../../src/universe/sky';
import { fluxOf, galaxyAt } from './universe-fixtures';

const BASE = 5000, WAVES = [.65, .55, .45], NONE = new Set<string>();
const AXES: [Vec3, Vec3, Vec3] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]], frame: PointFrame = { axes: AXES, middle: [3, -2, 5], unitMpc: .0047, reach2: 22000 ** 2 };
const view = (focal: number): View => ({ width: 640, height: 400, focal, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], axes: AXES, eye: [3, -2, 5] });
/** Ahead of that view, `mpc` away and a little aside. */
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
it('stands where the galaxy stands, to a thousandth of a pixel of a long lens', () => {
  const list = [ahead(300), ahead(9000, '9/1/0/0/0')], r = pointRecords(list, WAVES, frame), words = new Uint32Array(r.buffer);
  expect(r.byteLength).toBe(list.length * 48);
  list.forEach((g, i) => {
    const o = i * STRIDE, p = [0, 1, 2].map(k => r[o + Word.pos + k]! + r[o + Word.reference + k]!), u = g.at.map((x, a) => x - frame.middle[a]!);
    const away = Math.hypot(...AXES.map((a, k) => a[0] * u[0]! + a[1] * u[1]! + a[2] * u[2]! - p[k]! * frame.unitMpc)) / Math.hypot(...u); expect(away * 5e7).toBeLessThan(1e-3);
    const m = words[o + Word.meta]!; expect(m & POINT_PRECISE).toBe(POINT_PRECISE); expect(metaArchetype(m)).toBe(SourceArchetype.POINT_STAR); expect(metaProvenance(m)).toBe(OF_THE_SKY); expect(m >>> 23 & 7).toBe(FAMILY_GALAXY);
  });
});
it('gives neither point nor row to the galaxy the march draws, and rows to those past the room of the points', () => {
  const list = Array.from({ length: 6 }, (_, i) => ahead(2000 + i, `9/${i}/0/0/0`)), w = shares(list, [1, 1, .5, 1, 1, 1], new Set(['9/1/0/0/0']), [3, -2, 5], 1000, 4);
  expect([...w.points]).toEqual([1, 0, .5, 1]); expect([...w.rows]).toEqual([0, 0, 0, 0, 1, 1]);
  let before = 1; for (let f = 1; f < 1e6; f *= 1.02) { const s = asPoint(4, 100, f); expect(s).toBeLessThanOrEqual(before); expect(before - s).toBeLessThan(.06); before = s; } expect(before).toBe(0);
});
