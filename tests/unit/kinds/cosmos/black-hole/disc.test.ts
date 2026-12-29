import { valueOf } from '../../../names/value';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import { radiance } from '../../../../../src/core/physics/light/planck';
import { fedHole } from '../../../../../src/engine/simulate/worlds/scene';
import { hottest, makeTables, useCore } from '../../../../../src/kinds/cosmos/black-hole/index';
import type { DiscTables } from '../../../../../src/kinds/cosmos/black-hole/core';
import { paths } from '../../../../../src/engine/simulate/light/lens/path/paths';
import { bentTo } from '../../../../../src/engine/simulate/light/lens/bend';
import { RayTable } from '../../../../../src/engine/simulate/light/lens/mass/table';
import { tableDistance, turned } from '../../../../../src/kinds/cosmos/black-hole/disc/distance';
import { planckRows } from '../../../../../src/engine/render/light/lens/sky/planck-rows';
import { compute } from '../../../engine/render/shaders/compute';
import disc from '../../../../../src/kinds/cosmos/black-hole/disc.wgsl?raw';
import { HEAD, ROW, rowsWgsl } from '../../../../../src/kinds/cosmos/black-hole/disc/rows';
import { marchDisc } from './march';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { unit } from '../../../../body/poses';

const SECOND = 1n << 32n, scene = fedHole(), hole = scene.spheres[0]!.hole!, bands: Bands = { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 };
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
let made: DiscTables, core: ArrayBuffer;
beforeAll(async () => { const b = readFileSync(new URL('../../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url)); core = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; useCore(core); made = valueOf(await makeTables(hole.disc)); });

it('leaves gas and whole-disc readings out of the shipped bindings', () => {
  const names = WebAssembly.Module.exports(new WebAssembly.Module(core)).map(entry => entry.name);
  expect(names).not.toContain('disc_gas');
  expect(names).not.toContain('disc_far');
  expect(made).not.toHaveProperty('gas');
  expect(made).not.toHaveProperty('far');
});

it('reads the circular orbit of gas from the disc rows', () => {
  const velocity = compute(`
    @group(0) @binding(2) var<storage, read> rows: array<vec4f>;
    ${rowsWgsl}
    ${disc.slice(disc.indexOf('fn hd_velocity'), disc.indexOf('fn hd_law'))}`, `
    let v = hd_velocity(hole_disc_head(0u), given[i], 0.0);
    for (var j = 0u; j < 3u; j++) { result[offset + j] = v[j]; }`, 3);
  // source: Schwarzschild circular equatorial orbits, u^t = (1 - 3/r)^(-1/2), angular velocity = r^(-3/2).
  const radii = new Float32Array([6, 12, 24]);
  const out = velocity(radii, radii.length, made.rows());
  radii.forEach((r, i) => {
    expect(out[3 * i]).toBeCloseTo(1 / Math.sqrt(1 - 3 / r), 6);
    expect(out[3 * i + 1]).toBe(0);
    expect(out[3 * i + 2]! / out[3 * i]!).toBeCloseTo(r ** -1.5, 7);
  });
});

describe('a black hole with a disc', () => {
  it('reads the thermal peak from the spin-dependent near disc rows', async () => {
    const disc = { ...hole.disc, massSun: 10, eddington: 0.1, stress: 0 };
    const peak = async (spin: number) => {
      const tables = valueOf(await makeTables({ ...disc, spin }));
      try { return hottest(tables.rows()); }
      finally { tables.free(); }
    };
    const retrograde = await peak(-0.95), still = await peak(0), prograde = await peak(0.95);
    expect(retrograde).toBeLessThan(still);
    expect(still).toBeLessThan(prograde);
    expect(retrograde).toBeGreaterThan(0);
    expect(Number.isFinite(prograde)).toBe(true);
  });
  it('uses one table of paths over a step of distance, with the way it looks changed by the rest', () => {
    for (const r of [8, 61.3, 900]) expect(Math.abs(tableDistance(r) / r - 1)).toBeLessThan(.0101);
    const eye: Vector3 = [0, 60, 5], fwd = unit([.1, -1, 0]), to = unit(eye.map(x => -x) as Vector3); expect(Math.acos(dot(turned(fwd, eye, 1.01), to)) * 1.01).toBeCloseTo(Math.acos(dot(fwd, to)), 9); expect(turned(fwd, eye, 1).every((x, i) => Math.abs(x - fwd[i]!) < 1e-12)).toBe(true);
  });
  it('takes its colour from the Planck law at its own heat, shifted by its motion and the hole, and from nothing else', () => {
    const rows = planckRows(bands), i = 700, T = 300 * 1e6 ** (i / 2047); [.62, .55, .45].forEach((um, c) => expect(Math.exp(rows[4 * i + c]!) / radiance(T, um)).toBeCloseTo(1, 4));
    const l = 60, a = 5 * Math.PI / 180, eye: [number, number, number] = [0, l * Math.cos(a), l * Math.sin(a)];
    const dir = (x: number, y: number): Vector3 => { const f = [0, -Math.cos(a), -Math.sin(a)], u = [0, -Math.sin(a), Math.cos(a)]; return unit([0, 1, 2].map(k => f[k]! + (k ? 0 : -x) + y * u[k]!) as Vector3); };
    const side = (s: number) => { const o = marchDisc(made, hole.disc.outerRg, eye, Array.from({ length: 64 }, (_, k) => dir(s * (.14 + .1 * (k % 8) / 8), .004 * (Math.floor(k / 8) - 4))), rows), t = [0, 0, 0]; for (let k = 0; k < 64; k++) for (let c = 0; c < 3; c++) t[c]! += o[4 * k + c]!; return t; };
    const left = side(-1), right = side(1), near = left[1]! > right[1]! ? left : right, away = near === left ? right : left;
    expect(near[1]! / away[1]!).toBeGreaterThan(3); expect(near[2]! / near[0]!).toBeGreaterThan(1.2 * away[2]! / away[0]!);
  });
  it('is dark in the middle and lets nothing through it', () => { const rows = planckRows(bands), o = marchDisc(made, hole.disc.outerRg, [0, 40, 63], [[0, -40 / Math.hypot(40, 63), -63 / Math.hypot(40, 63)]], rows); expect(o[3]).toBe(0); expect(o[0]).toBe(0); });
  it('shows the same moment however it was reached, also at the age of the universe', () => {
    const year = 31_557_600n * SECOND;
    for (const t of [0n, 13_787_000_000n * year]) { const first = made.clocks(t); made.clocks(t - 977n * SECOND); expect(made.clocks(t)).toEqual(first); }
    expect(made.clocks(3n * year)).not.toEqual(made.clocks(4n * year));
    const o = made.rows(); expect(o).toHaveLength(4 * ROW.clocks); expect(o[HEAD.indexOf('ri')]).toBeCloseTo(6, 5); expect(o.every(Number.isFinite)).toBe(true); expect(hottest(o)).toBeGreaterThan(1000);
  });
  it('says where a bent ray comes from: straight on far from the hole, 4 GM/c^2 over the distance aside nearer, and nothing for one that falls in', () => {
    const r = 1000, all = new RayTable(Float32Array.from(paths(r, 256, 128).all), r); expect(all.round(.001)).toBeNull();
    const bend = (turn: number) => all.round(turn)! - (Math.PI - turn);
    for (const turn of [.05, .1, .3, 1, 2]) { const b = r * Math.sin(turn), weak = 2 * (1 + Math.cos(turn)) / b; expect(bend(turn) / weak, `${turn}`).toBeGreaterThan(.93); expect(bend(turn) / weak).toBeLessThan(1.2); }
    for (let t = .3; t < 2.5; t += .013) { const m = bend(t), h = .004; expect(Math.abs(m - (bend(t - h) + bend(t + h)) / 2)).toBeLessThan(3e-5 + 3 * h * h * m); }
    expect(bentTo(1e6, 4e-4)).toBeCloseTo(.01, 6);
  });
});
it('ships a core without the path of anyone\'s home folder', () => { expect(readFileSync(new URL('../../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url), 'latin1')).not.toMatch(/\/(Users|home)\/|[A-Z]:\\Users/); });
