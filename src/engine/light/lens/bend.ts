/**
 * The one face of lensing. In: things with mass, each at a place, by their mass profile (fields.ts, mass.ts) or their metric. Out: for a direction, where that light comes from, how
 * much it is magnified, and whether it falls in; for a thing behind, its images with their light and how much later each arrives. Nothing here knows who asks.
 *
 * One rule chooses the path near a compact thing: the cheap map keeps the first term of the bend in GM/c^2 over the distance passed at; where the first term it leaves out,
 * 15 pi / 4 of the square, is over SHARE of a pixel, the exact ray is taken. No switch, and no jump larger than that share.
 *
 * Metres, kilograms, seconds, radians; the axes of whoever asks, the eye at the origin. Still masses: a lens that moves is out by about its speed over that of light.
 */
import { C as C_KMS, type Lens as Field } from './mass/fields';
import { integrate } from '../../../core/math/quadrature';
import type { RayTable } from './mass/table';

export type V3 = [number, number, number];
/** The most the cheap map may be out by, of a pixel. */
export const SHARE = .25;
const C = C_KMS * 1e3, G = 6.6743e-11, KPC_M = 3.0856775814913673e19, LEFT_OUT = 15 * Math.PI / 4;
export interface Mass {
  id: string; at: V3;
  /** Of a compact thing, kg: a point or a hole. */
  kg?: number;
  /** none: a mass whose light is bent weakly wherever one looks. hole: also what the cheap map leaves out, and rays that fall in. Turning and charged holes: a place for them only; they are refused. */
  metric?: { kind: 'none' | 'hole'; spin?: number; charge?: number };
  /** Of a wide one: its bend across the plane it stands in, kpc from its middle (mass.ts, composite). `up`: the way of that plane's second axis. */
  field?: Field; up?: V3;
  /** Rays already worked out for this eye. */
  table?: RayTable;
}
export interface Bent {
  /** Where the light comes from. Null: from nowhere, the ray falls in. */
  to: V3 | null;
  /** Light of a small thing there over what it has without lenses. Behind a caustic it is large, never endless. */
  gain: number;
  by: 'straight' | 'cheap' | 'exact';
}
export interface Image { /** Direction it is seen in. */ at: V3; gain: number; /** Seconds after the first image; for compact things only. */ later: number | null }

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.sqrt(dot(a, a)), times = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], unit = (a: V3) => times(a, 1 / len(a));
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const across = (d: V3): [V3, V3] => { const x = unit(cross(d, Math.abs(d[0]) < .7 ? [1, 0, 0] : [0, 1, 0])); return [x, cross(d, x)]; };
/** GM/c^2, m. */
export const gravityRadius = (kg: number) => G * kg / (C * C);
/** Nearer than this, GM/c^2, the exact ray is taken; pixel in radians. */
export const exactWithin = (pixel: number) => Math.sqrt(LEFT_OUT / (SHARE * pixel));
/** Beyond this angle from a mass `r` GM/c^2 away its whole bend is under a pixel. */
export const bentTo = (r: number, pixel: number) => 4 / (r * pixel);

/** Angle swept round a still hole by the ray that an eye at rest `r` GM/c^2 away sees at the angle `turn` from it. Null: it falls in. Exact: the integral of the path itself. */
export function sweep(r: number, turn: number): number | null {
  const lapse = Math.sqrt(1 - 2 / r), s = Math.sin(turn), b = r * s / lapse;
  if (b < 1e-9 * r) return turn < 1 ? null : 0;
  const q = 1 / (b * b), u0 = 1 / r;
  // So near a path that has no nearest place: inward it falls in, outward it only leaves.
  if (b <= 3 * Math.sqrt(3)) return turn < Math.PI / 2 ? null : integrate(u => [1 / Math.sqrt(q - u * u + 2 * u * u * u)], 0, u0, 1e-11)[0]!;
  // (du / dangle)^2 = 1/b^2 - u^2 + 2 u^3, from far away to the place nearest the hole, where it is 0: the smallest root above none.
  let lo = 0, hi = 1 / 3;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (q - m * m + 2 * m * m * m > 0) lo = m; else hi = m; }
  const top = (lo + hi) / 2;
  // With u = top - v^2 the root at the nearest place is gone: du / sqrt(...) = 2 dv / sqrt(the cubic over v^2).
  const from = (u: number) => integrate(v => { const x = top - v * v; return [2 / Math.sqrt(Math.max(top + x - 2 * (top * top + top * x + x * x), 1e-300))]; }, 0, Math.sqrt(Math.max(top - u, 0)), 1e-11)[0]!;
  const whole = from(0), part = u0 >= top ? 0 : from(u0);
  return turn < Math.PI / 2 ? whole + part : whole - part;
}
/** The same by the cheap map: straight on, and the first term of the bend for an eye at any distance. */
export const cheapSweep = (r: number, turn: number) => Math.PI - turn + 2 * (1 + Math.cos(turn)) / (r * Math.sin(turn));

interface Ray { p: V3; d: V3 }
export class Lenses {
  /** `pixel`: radians. */
  constructor(readonly masses: readonly Mass[], readonly pixel: number) {
    for (const m of masses) if (m.metric?.spin || m.metric?.charge) throw new RangeError(`${m.id}: turning and charged holes are not built`);
  }
  /** Past one mass: the ray as the straight line that it is again far behind it. Null: it fell in. */
  private past(ray: Ray, m: Mass, way: { by: Bent['by'] }): Ray | null {
    const away = add(ray.p, m.at, -1), ahead = -dot(away, ray.d);
    if (m.field) {
      if (ahead <= 0) return ray;
      const at = add(ray.p, ray.d, ahead), z = unit(m.at), y0 = m.up ?? across(z)[1], x = unit(cross(y0, z)), y = cross(z, x), off = add(at, m.at, -1), { alpha } = m.field([dot(off, x) / KPC_M, dot(off, y) / KPC_M]);
      if (alpha[0] || alpha[1]) way.by = way.by === 'exact' ? 'exact' : 'cheap';
      return { p: at, d: unit(add(add(ray.d, x, -alpha[0]), y, -alpha[1])) };
    }
    if (!m.kg) return ray;
    const g = gravityRadius(m.kg), r = len(away) / g, e1 = unit(away), side = add(ray.d, e1, -dot(ray.d, e1)), s = len(side), turn = Math.atan2(s, -dot(ray.d, e1));
    if (s < 1e-14) return m.metric?.kind === 'hole' && turn < 1 ? null : ray;
    const b = r * s, near = m.metric?.kind === 'hole' && b < exactWithin(this.pixel) && (ahead > 0 || r < exactWithin(this.pixel));
    if (r <= 3 && m.metric?.kind === 'hole') throw new RangeError(`${m.id}: the eye must stand outside 3 GM/c^2`);
    const round = near ? m.table ? m.table.round(turn, r) : sweep(r, turn) : cheapSweep(r, turn);
    if (round === null) return null;
    way.by = near || way.by === 'exact' ? 'exact' : 'cheap';
    const e2 = times(side, 1 / s), c = Math.cos(round), n = Math.sin(round), d: V3 = add(times(e1, c), e2, n), out: V3 = add(times(e1, n), e2, -c);
    return { p: add(m.at, out, b * g / (near ? Math.sqrt(1 - 2 / r) : 1)), d };
  }
  private run(d: V3, far: number): { ray: Ray | null; by: Bent['by'] } {
    let ray: Ray | null = { p: [0, 0, 0], d: unit(d) }; const way = { by: 'straight' as Bent['by'] };
    // In the order in which the light seen now met them, the last first.
    const row = this.masses.map(m => ({ m, s: dot(m.at, ray!.d) })).filter(x => x.s < far).sort((a, b) => a.s - b.s);
    for (const { m } of row) { ray = this.past(ray, m, way); if (!ray) break; }
    return { ray, by: way.by };
  }
  /** Where the light seen in this direction comes from, far behind everything. Null: from nowhere. */
  from(d: V3): V3 | null { return this.run(d, Infinity).ray?.d ?? null; }
  /** The same with its magnification and the path that was taken. */
  bend(d: V3): Bent {
    const { ray, by } = this.run(d, Infinity);
    if (by === 'straight' && ray) return { to: d, gain: 1, by };
    return ray ? { to: ray.d, gain: this.spread(d, q => this.from(q)), by } : { to: null, gain: 0, by: 'exact' };
  }
  /** Sky as seen over sky as it is, from how directions side by side part. */
  private spread(d: V3, to: (d: V3) => V3 | null): number {
    const z = unit(d), [x, y] = across(z), h = Math.min(this.pixel / 4, 1e-6), at = [x, y].map(a => [to(unit(add(z, a, h))), to(unit(add(z, a, -h)))]);
    if (at.some(([p, q]) => !p || !q)) return 0;
    const [a, b] = at.map(([p, q]) => times(add(p!, q!, -1), 1 / (2 * h))) as [V3, V3], area = len(cross(a, b));
    return Math.min(1 / Math.max(area, 1e-9), 1e9);
  }
  /** Images of a thing at a place, brightest first. `least`: light under which one is left out. Looked for on both sides of every mass, then made exact; a wide uneven lens may have more. */
  images(at: V3, least = 1e-4): Image[] {
    const D = len(at), straight = unit(at), found: Image[] = [];
    // How far beside the place the ray passes, as an angle from the eye.
    const miss = (d: V3): V3 | null => { const { ray } = this.run(d, dot(at, unit(d)) * (1 - 1e-12)); if (!ray) return null; const o = add(at, ray.p, -1); return times(add(o, ray.d, -dot(o, ray.d)), 1 / D); };
    const behind = this.masses.filter(m => dot(m.at, straight) < D && dot(m.at, straight) > -D), starts: V3[] = [straight];
    for (const m of behind) {
      const z = unit(m.at), side = add(straight, z, -dot(straight, z)), x = len(side) > 1e-13 ? unit(side) : across(z)[0], beta = Math.atan2(len(side), dot(straight, z)), l = len(m.at), ring = m.kg ? Math.sqrt(4 * gravityRadius(m.kg) * Math.max(D - l, 0) / (l * D)) : 0;
      const q = Math.sqrt(beta * beta + 4 * ring * ring);
      if (ring) for (const t of [(beta + q) / 2, (beta - q) / 2]) starts.push(add(times(z, Math.cos(t)), x, Math.sin(t)));
      else for (const t of [-3, -1, 1, 3]) starts.push(unit(add(z, x, t * Math.max(beta, 5e-6))));
    }
    for (const start of starts) {
      let d = start, f = miss(d), ok = false;
      for (let i = 0; i < 60 && f; i++) {
        if (len(f) < 1e-6 * this.pixel) { ok = true; break; }
        const [x, y] = across(d), h = Math.max(1e-3 * len(f), 1e-13), a = miss(unit(add(d, x, h))), b = miss(unit(add(d, y, h)));
        if (!a || !b) break;
        const A = [dot(add(a, f, -1), x) / h, dot(add(b, f, -1), x) / h, dot(add(a, f, -1), y) / h, dot(add(b, f, -1), y) / h] as const, det = A[0] * A[3] - A[1] * A[2], u = dot(f, x), v = dot(f, y);
        let dx = -(A[3] * u - A[1] * v) / det, dy = -(A[0] * v - A[2] * u) / det; if (!Number.isFinite(dx + dy)) break;
        // Shorter and shorter steps until it comes nearer.
        let next: V3 | null = null, g: V3 | null = null; for (let k = 0; k < 30; k++, dx /= 2, dy /= 2) { next = unit(add(add(d, x, dx), y, dy)); g = miss(next); if (g && len(g) < len(f)) break; g = null; }
        if (!g) { ok = len(f) < 1e-3 * this.pixel; break; }
        d = next!; f = g;
      }
      if (!ok || found.some(o => len(add(o.at, d, -1)) < 1e-3 * this.pixel)) continue;
      const gain = this.masses.length ? this.spread(d, q => { const m = miss(q); return m ? add(straight, m, -1) : null; }) : 1;
      if (gain >= least) found.push({ at: d, gain, later: this.travel(d, at) });
    }
    const first = Math.min(...found.map(f => f.later ?? 0));
    return found.map(f => ({ ...f, later: f.later === null ? null : f.later - first })).sort((a, b) => b.gain - a.gain);
  }
  /** Seconds of the way to an image, up to a part that all images share: longer by the detour, and slowed near each mass (Shapiro). */
  private travel(d: V3, at: V3): number | null {
    if (this.masses.some(m => m.field)) return null;
    const D = len(at); let sum = 0;
    for (const m of this.masses) {
      const l = dot(m.at, unit(at)); if (!m.kg || l <= 0 || l >= D) continue;
      const o = add(m.at, d, -dot(m.at, d)), b = len(o), s = unit(at), g = gravityRadius(m.kg), hit = add(times(d, l), times(s, l), -1), detour = dot(hit, hit) * D / (2 * l * (D - l));
      sum += (detour - 4 * g * Math.log(b / l)) / C;
    }
    return sum;
  }
}
