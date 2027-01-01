import type { Vector3 } from '../../../../core/physics/matter/types';
import { FLOWN } from '../flights/pose';
import { add, dot, len, scale, sub } from '../../../../core/math/vec';
import { burnersOf, fumesOf, lampsOf, puffsOf, type Lamp } from '../core';
import { PICTURES } from '../pictures';
import type { Burner, Plume } from './plume';

const short = (x: number) => Number(x.toPrecision(6));
const reader = (v: ArrayLike<number>, from = 0) => { let o = from; const n = () => short(v[o++]!), v3 = (): Vector3 => [n(), n(), n()]; return { n, v3, get at() { return o; } }; };
type Reader = ReturnType<typeof reader>;
const rowsOf = (r: Reader, wide: number) => Array.from({ length: r.n() }, () => Array.from({ length: wide }, r.n));
const json = (all: Readonly<Record<string, readonly object[]>>) => `{\n${Object.entries(all).map(([key, list]) => ` ${JSON.stringify(key)}: [\n${list.map(one => '  ' + JSON.stringify(one)).join(',\n')}]`).join(',\n')}\n}\n`;

export function writtenBurners(): string {
  return json(Object.fromEntries(Object.keys(FLOWN).map(id => {
    const v = burnersOf(id), out: Burner[] = [];
    for (let at = 0; at < v.length;) {
      const r = reader(v, at), body = r.n(), fuel = r.n(), mouths = r.n();
      const own = { at: r.v3(), dir: r.v3(), x: r.v3(), y: r.v3(), mouthM: r.n(), allM: r.n(), exitK: r.n(), densityKgM3: r.n(), soot: r.n(), speedMS: r.n(), film: r.n(), fuel,
        mouths: Array.from({ length: mouths }, () => [r.n(), r.n()] as const) };
      out.push({ body, own, pressed: rowsOf(r, 8), burns: rowsOf(r, 3) });
      at = r.at;
    }
    return [id, out];
  })));
}

// source: rust/src/craft/engines/smoke.rs `puffs`
export function writtenSmokes(): string {
  return json(Object.fromEntries(PICTURES.filter(([, line]) => line.startsWith('craft launch ')).flatMap(([, line]) => {
    const v = puffsOf(line), all: { groundM: number; finestM: number; puffs: number[] }[] = [];
    for (let at = 0; at < v.length;) {
      const count = v[at]!, puffs = Array.from(v.subarray(at + 3, at + 3 + 5 * count), (x, i) => Number(i % 5 === 4 ? x.toPrecision(3) : x.toFixed(1)));
      all.push({ groundM: v[at + 1]!, finestM: short(v[at + 2]!), puffs });
      at += 3 + 5 * count;
    }
    return all.length ? [[line, all]] : [];
  })));
}

// source: rust/src/fume.rs `jet`
const JET = 4;
// source: rust/src/craft/engines/jet.rs `Jet::lamps`, the lamps of a plume stand on its axis
const ON_AXIS_M = 0.01;
function litOf(at: Vector3, dir: Vector3, lamps: readonly Lamp[]) {
  const own = lamps.flatMap(lamp => { const d = sub(lamp.at, at), along = dot(d, dir); return along > 0 && len(add(d, scale(dir, -along))) < ON_AXIS_M ? [{ klm: lamp.klm, along }] : []; });
  const klm = own.reduce((sum, lamp) => sum + lamp.klm, 0);
  return { klm: short(klm), litM: klm ? short(own.reduce((sum, lamp) => sum + lamp.klm * lamp.along, 0) / klm) : 0 };
}
export function plumeOf(words: Uint32Array<ArrayBuffer>, lamps: readonly Lamp[]): Plume {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length), r = reader(f, 1);
  const place = { at: r.v3(), dir: r.v3(), x: r.v3(), y: r.v3(), mouthM: r.n(), allM: r.n(), exitK: r.n(), densityKgM3: r.n(), soot: r.n(), mach: r.n(), over: r.n(), pressurePa: r.n() };
  const speedMS = r.n(), timeS = r.n(), longM = r.n(), openRad = r.n(), film = r.n(), on = r.n(), wideM = r.n(), [seed = 0, fuel = 0, many = 0] = words.subarray(r.at, r.at + 3), mouths = reader(f, r.at + 3);
  return { ...place, ...litOf(place.at, place.dir, lamps), longM, openRad, film, on, wideM, seed, fuel, ranM: short(0.45 * speedMS * timeS), mouths: Array.from({ length: many }, () => [mouths.n(), mouths.n()] as const) };
}
// source: rust/src/fume.rs `entry`; a body that falls is kept as gas that streams off it, with its speed where a plume has its Mach number
const ENTRY = 6, FALLS = 8;
function fallOf(words: Uint32Array<ArrayBuffer>): Plume {
  const r = reader(new Float32Array(words.buffer, words.byteOffset, words.length), 1), at = r.v3(), way = r.v3(), x = r.v3(), y = r.v3();
  const mouthM = r.n(), mach = r.n(), densityKgM3 = r.n(), timeS = r.n(), longM = r.n(), exitK = r.n();
  return { at, dir: scale(way, -1) as Vector3, x, y, mouthM, allM: mouthM, exitK, densityKgM3, soot: 0, mach, over: 1, pressurePa: 0, klm: 0, litM: 0, longM, openRad: 0, film: 0, on: 1,
    wideM: short(0.62 * longM), seed: 211, fuel: FALLS, ranM: short(timeS * mach * 0.02), mouths: [] };
}
export function writtenLines(): string {
  return json(Object.fromEntries(PICTURES.filter(([, line]) => line.startsWith('craft ')).flatMap(([, line]) => {
    const lamps = lampsOf(line), jets = fumesOf(line).flatMap(words => words[0] === JET ? [plumeOf(words, lamps)] : words[0] === ENTRY ? [fallOf(words)] : []);
    return jets.length ? [[line, jets]] : [];
  })));
}
