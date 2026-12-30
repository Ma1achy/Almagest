import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { ATM, air, carries, loss } from '../../../../../../src/engine/sound/medium/air';
import { STUFF, late, mirror, throws } from '../../../../../../src/engine/sound/medium/echo';
import { EVERY, KNOCKS, PITCH, SKINS, GROUND, answer, due, keyed, mediumOf, reach, stands, type Medium, type Vector3 } from '../../../../../../src/engine/render/camera/senses/sense';
import { SENSE_BYTES, momentOf, senseRow } from '../../../../../../src/engine/render/camera/senses/samples';
import { senseWords } from '../../../../../../src/engine/render/camera/senses/legend';
import { thinAir } from '../../../../../../src/makers/land/planet-sites/air';
import { SECOND } from '../../../../../../src/universe/time/clock';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import old from './tone.reference.json';

const shader = readFileSync('src/engine/render/camera/shaders/senses.wgsl', 'utf8');
const near = (a: number, b: number, share: number) => expect(Math.abs(a / b - 1)).toBeLessThan(share);
// source: rock world test hall, eye height 4 m
const HALL: Medium = { sound: 382, loss: [1.3e-5, 7.4e-4, 0.033] };
const wall = (far: number, from: Vector3, m = HALL, e: Vector3 = [1, 1, 1]) => {
  const to: Vector3 = [from[0], from[1] - far, from[2]];
  return { heard: answer(m, GROUND, e, [0, -1, 0], [0, 1, 0], far, to, false), after: due(m, Math.hypot(...to), far) };
};

describe('other senses', () => {
  it('are off unless asked for', () => { expect(makeDefaultObs().sense).toBeUndefined(); });
  it('keep the laws of the rock world\'s air', () => {
    const q = air(300, 1e4);
    near(q.rho, 1e4 * 0.04401 / 8.314 / 300, 0.002);
    near(q.sound, 269, 0.02);
    near(q.gamma, 1.29, 0.01);
    near(air(273.15, ATM).rho, 1.977, 0.01);
    const plain = air(483, 100 * ATM);
    expect(carries(plain, 100)).toBeGreaterThan(1e5);
    expect(carries(plain, 40000)).toBeLessThan(30);
    expect(loss(plain, 2000)).toBeGreaterThan(3.7 * loss(plain, 1000));
    near(late(plain, 100, 100), 0.6, 0.12);
    expect(throws(plain, STUFF.basalt!)).toBeGreaterThan(0.98);
    expect(throws(plain, STUFF.silicone!)).toBeLessThan(throws(plain, STUFF.basalt!));
    expect(mirror(STUFF.glass!, 0.15, 1)).toBeGreaterThan(0.9);
  });
  it('hear a wall when it must, and by the square of the way', () => {
    expect(wall(60, [0, 0, 0]).after).toBeCloseTo(0.314, 3);
    const side = wall(60, [20, 10, 0]); expect(side.after).toBeCloseTo((Math.hypot(20, 50) + 60) / 382, 9); expect(side.heard[0]).toBeGreaterThan(50 * side.heard[2]);
    const clear = { ...HALL, loss: [0, 0, 0] as Vector3 }; near(wall(30, [0, 0, 0], clear).heard[0] / wall(60, [0, 0, 0], clear).heard[0], 4, 0.05);
    expect(stands(0.31, 0, 0.314, false)).toBe(0); expect(stands(0.315, 0, 0.314, false)).toBeGreaterThan(10);
  });
  it('show the key of the first sound pictures', () => { old.heard.forEach((h, i) => keyed(h as Vector3, 42).forEach((v, c) => expect(v).toBeCloseTo(old.colour[i]![c]!, 5))); });
  it('take the air of a world, and find none in empty space', () => {
    expect(mediumOf(undefined)).toBeNull(); expect(mediumOf({ ...thinAir, pressurePa: 0 })).toBeNull();
    // source: Stokes and Kirchhoff, loss grows as frequency squared over pressure: 1 Pa lets low waves by for metres and stops high ones within one.
    const trace = mediumOf({ ...thinAir, pressurePa: 1 })!, thin = mediumOf({ ...thinAir, pressurePa: 10 })!;
    expect(trace.loss[0]).toBeLessThan(1);
    expect(Math.exp(-trace.loss[2])).toBeLessThan(1e-9);
    near(trace.loss[2] / thin.loss[2], 10, 0.05);
    const home = mediumOf({ ...thinAir, pressurePa: 101325, temperatureK: 293.15, molarKg: 0.02896 })!; near(home.sound, 343, 0.01);
    // source: ISO 9613-1 at moderate humidity, about 2 dB per 100 m at 3 kHz and 40–60 at 20 kHz
    const db = home.loss.map(l => 100 * l * 4.343);
    expect(db[0]).toBeLessThan(0.5);
    expect(db[1]).toBeGreaterThan(1);
    expect(db[1]).toBeLessThan(5);
    expect(db[2]).toBeGreaterThan(30);
    expect(db[2]).toBeLessThan(70);
    near(mediumOf(thinAir)!.sound, 230, 0.05);
    expect(senseWords('no air', null).last).toBe('No air here: nothing to hear');
  });
  it('are a function of the clock', () => {
    expect(momentOf(0n)).toBe(0.12); expect(momentOf(SECOND * 9n, 0)).toBeCloseTo(1, 9); expect(momentOf(-SECOND, 0)).toBeCloseTo(3, 9);
    expect(stands(1, 0, 0.3, true)).toBeCloseTo(stands(1 + EVERY, 0, 0.3, true), 9);
    expect(reach(1.7)).toEqual([1, 1000]); expect(reach(4e5)).toEqual([1e5, 1e8]);
  });
  it('do on the graphics card what the laws say', () => {
    const frame = { width: 1600, height: 1000, focal: 1200, eyeKm: [[0.2, 3000, -0.4] as Vector3] }, row = senseRow(frame, HALL, false, 2, 0.12, true);
    expect(row.byteLength).toBe(SENSE_BYTES); expect(shader).toContain(`knocks: array<Knocks, ${KNOCKS.length}>`);
    const fn = (name: string) => { const i = shader.indexOf(`fn ${name}(`); return shader.slice(i, shader.indexOf('\n}', i) + 2); },
      kinds = shader.slice(shader.indexOf('struct Knocks'), shader.indexOf('@group'));
    const cases = Array.from({ length: 24 }, (_, i) => { const u = (k: number) => { const x = Math.sin(12.9898 * (i + 1) + 78.233 * k) * 43758.5453;
    return x - Math.floor(x); },
      unit = (a: number): Vector3 => { const z = 2 * u(a) - 1, q = Math.sqrt(1 - z * z), t = 6.283 * u(a + 1); return [q * Math.cos(t), q * Math.sin(t), z]; };
      return { n: unit(1), ray: unit(3), back: 1 + 80 * u(5), to: unit(6).map(v => v * (0.5 + 60 * u(8))) as Vector3, shut: i % 3 === 0, late: 6 * u(9) }; });
    const inp = new Float32Array(cases.flatMap(c => [...c.n, c.back, ...c.ray, Number(c.shut), ...c.to, c.late])), out = new Float32Array(4 * cases.length);
    const code = `${kinds}
@group(0) @binding(0) var<uniform> sense: Sense;
@group(0) @binding(1) var<storage, read> inp: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
${fn('answer')}
${fn('stands')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) {
  let a = inp[3u * g.x];
  let b = inp[3u * g.x + 1u];
  let c = inp[3u * g.x + 2u];
  out[g.x] = vec4f(answer(sense.skins[g.x % 6u].xyz, vec3f(1.0, 0.5, 2.0), a.xyz, b.xyz, a.w, c.xyz, b.w > 0.5), stands(0.02, c.w));
}`;
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [cases.length, 1, 1], { 0: { 0: row, 1: inp, 2: out } });
    cases.forEach((c, i) => {
      answer(HALL, SKINS[i % 6]!, [1, 0.5, 2], c.n, c.ray, c.back, c.to, c.shut).forEach((v, b) => expect(Math.abs(out[4 * i + b]! - v)).toBeLessThan(1e-3 * v + 1e-12));
      near(out[4 * i + 3]!, stands(0.12, 0.02, c.late, true), 2e-3);
    });
    expect([...row.subarray(16, 19)].map(v => +(382 / v).toFixed(0))).toEqual(PITCH);
  });
});
