import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import { type Moment, seconds } from '../../../../universe/time/clock';
import { type Flare, flaresAt } from '../flare-law';
import { spotsOf, SUN_POLES } from '../sun/sunspots';
import { type SunNow, SOURCE } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { ThreadAsk } from './threads/lines';

const MOST_REGIONS = 14;
export function threadAsks(s: Sphere, now: SunNow, hours: number, eye: Vector3, near: boolean, flare?: ThreadAsk['flare']): ThreadAsk[] {
  const len = (v: readonly number[]) => Math.hypot(...v), mid = (p: { plus: Vector3; minus: Vector3 }): Vector3 => { const a = p.plus.map((x, i) => x + p.minus[i]!) as Vector3, l = len(a); return a.map(x => x / l) as Vector3; }, e = len(eye), facing = (m: Vector3) => (m[0] * eye[0] + m[1] * eye[1] + m[2] * eye[2]) / e, sep = (p: { plus: Vector3; minus: Vector3 }) => len(p.plus.map((x, i) => x - p.minus[i]!));
  const poles = now.poles.slice(0, SUN_POLES).flatMap(p => [...p.at, p.q].map(x => Number(x.toPrecision(7)))), fast = s.temperatureK < 4000, all = now.pairs.filter(p => sep(p) > .022 && facing(mid(p)) > -.35).sort((a, b) => b.area - a.area || a.uid - b.uid).slice(0, MOST_REGIONS);
  return all.map((p, i) => ({ seed: s.star!.seed % 1e6, mm: now.laws.mm, hours, m: now.m, rss: SOURCE, poles, peak: now.laws.bpeak, region: { plus: p.plus, minus: p.minus, area: p.area, uid: p.uid }, others: all.filter(q => q !== p).map(mid), sort: fast ? 'steady' as const : 'sun' as const, bundles: Math.trunc(Math.min(170, Math.max(18, 1500 * sep(p)))), per: near && i < 2 ? 26 : 9, storm: near ? 1 : .55, ...(flare && i === 0 ? { flare } : {}) }));
}
// source: The flare of a kept record: over the widest group, as wide as .75 of what lies between its poles (scenes.py, `v_flare`); in steps of three minutes, a day long.
export function keptFlare(s: Sphere, now: SunNow, t: Moment): ThreadAsk['flare'] {
  const p = [...now.pairs].sort((a, b) => b.area - a.area)[0], age = s.star!.flare! + seconds(t - (s.star!.since ?? 0n)) / 3600; if (!p || age < 0 || age > 24) return undefined;
  const m = p.plus.map((x, i) => x + p.minus[i]!), l = Math.hypot(...m); return { at: m.map(x => x / l) as Vector3, age: Math.round(20 * age) / 20, size: .75 * Math.hypot(...p.plus.map((x, i) => x - p.minus[i]!)), strength: 1 };
}
export const sunFlares = (s: Sphere, now: SunNow, t: Moment): Flare[] => flaresAt(s.star!, s.temperatureK, spotsOf(now), t);
