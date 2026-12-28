import { succeeded, type Result } from '../../core/result';
import { readSystem, type SavedSystem } from '../../session/star-systems/system';
import type { Vector3 } from './where';
import type { BitReader, BitWriter, Reading } from '../picture/bits';
import { type NameFault, bad, need, getF32, putF32, getF64, putF64, getBig, putBig, getText, putText } from './fields';

const float = new DataView(new ArrayBuffer(4));
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
const halves = new Map<string, [Map<number, number>, (h: number) => number]>();
// source: session/galaxy/star.ts held and starOf, 16-bit age and metals and a 32-bit light amplitude.
const AGE = (h: number) => Number(Math.min(13.5, Math.max(1e-3, 10 ** (half(h) - 9))).toPrecision(6)), METALS = (h: number) => Number(Math.min(.5, Math.max(-3, half(h))).toPrecision(4)), LIGHT = (a: number) => (a > 20 ? a : Math.log1p(Math.exp(a))) * 1e6;
function table(name: string, f: (h: number) => number) { let t = halves.get(name); if (!t) { const m = new Map<number, number>(); for (let h = 0; h < 65536; h++) { if ((h >> 10 & 31) === 31) continue; const v = f(h); if (!m.has(v)) m.set(v, h); } halves.set(name, t = [m, f]); } return t; }
function putNumber(w: BitWriter, v: number) { const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(v)), n = m && Number(m[2]! + (m[3] ?? '')); if (m && n! < 1e8 && (m[3]?.length ?? 0) < 16) w.put(1, 1).put(m[1] ? 1 : 0, 1).put(m[3]?.length ?? 0, 4).put(n!, 27); else { w.put(0, 1); putF64(w, v); } }
function* getNumber(r: BitReader): Reading<number> { if (!(yield* r.flag())) return (yield* getF64(r)); const minus = (yield* r.flag()), places = (yield* r.get(4)), t = String((yield* r.get(27))).padStart(places + 1, '0'); return Number(`${minus ? '-' : ''}${places ? `${t.slice(0, -places)}.${t.slice(-places)}` : t}`); }
function putStarNumber(w: BitWriter, name: string, f: (h: number) => number, v: number) { const h = table(name, f)[0].get(v); w.put(h === undefined ? 0 : 1, 1); if (h === undefined) putNumber(w, v); else w.put(h, 16); }
function* getStarNumber(r: BitReader, f: (h: number) => number): Reading<number> {
  return (yield* r.flag()) ? f((yield* r.get(16))) : (yield* getNumber(r));
}
function amplitude(light: number): number | null {
  const l = light / 1e6, near = Math.fround(l > 20 ? l : l > 0 ? Math.log(Math.expm1(l)) : NaN); if (!Number.isFinite(near)) return null;
  float.setFloat32(0, near); const bits = float.getInt32(0);
  for (const k of [0, 1, -1, 2, -2, 3, -3]) { float.setInt32(0, bits + k); const a = float.getFloat32(0); if (LIGHT(a) === light) return a; }
  return null;
}
const WITH_DISC = 3;
export function putSystem(w: BitWriter, s: SavedSystem): Result<void, NameFault> {
  putBig(w, BigInt(s.seed), 6);
  putStarNumber(w, 'age', AGE, s.age);
  putStarNumber(w, 'metals', METALS, s.metals);
  w.put(s.mass === 1 ? 1 : 0, 1);
  if (s.mass !== 1) putNumber(w, s.mass);
  if (s.fed !== undefined) {
    w.put(WITH_DISC, 2);
    putNumber(w, s.fed);
    const name = putText(w, s.disc ?? '');
    if (!name.ok) return name;
  }
  const a = s.light === undefined ? null : amplitude(s.light);
  w.put(s.light === undefined ? 0 : a === null ? 1 : 2, 2);
  if (a !== null) putF32(w, a);
  else if (s.light !== undefined) putNumber(w, s.light);
  for (const x of s.at) putF32(w, x);
  w.put(s.star ? 1 : 0, 1).put(s.stars === undefined ? 0 : 1, 1);
  if (s.stars !== undefined) w.put(Math.min(7, Math.max(0, Math.round(s.stars))), 3);
  return succeeded(undefined);
}

export function* getSystem(r: BitReader): Reading<SavedSystem> {
  const seed = Number((yield* getBig(r, 6, 53))), age = (yield* getStarNumber(r, AGE)), metals = (yield* getStarNumber(r, METALS));
  const mass = (yield* r.flag()) ? 1 : (yield* getNumber(r));
  let kind = (yield* r.get(2));
  const feeding = kind === WITH_DISC ? { fed: (yield* getNumber(r)), disc: (yield* getText(r)) || undefined } : undefined;
  if (feeding) kind = (yield* r.get(2));
  yield* need(kind < WITH_DISC, 'Not a star');
  const light = kind === 1 ? (yield* getNumber(r)) : kind === 2 ? LIGHT((yield* getF32(r))) : undefined;
  const at: Vector3 = [(yield* getF32(r)), (yield* getF32(r)), (yield* getF32(r))];
  const star = (yield* r.flag()), stars = (yield* r.flag()) ? (yield* r.get(3)) : undefined;
  return readSystem({ seed, age, metals, mass, at, light, star, stars, ...feeding }) ?? (yield* bad('Not a system'));
}
