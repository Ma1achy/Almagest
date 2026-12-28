import { failed, succeeded, type Result } from '../../../core/result';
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

export type Vector3 = [number, number, number];
/** The most the cheap map may be out by, of a pixel. */
export const SHARE = .25;
const C = C_KMS * 1e3, G = 6.6743e-11, KPC_M = 3.0856775814913673e19, LEFT_OUT = 15 * Math.PI / 4;
export interface Mass {
  id: string; at: Vector3;
  kg?: number;
  metric?: { kind: 'none' | 'hole'; spin?: number; charge?: number };
  /** Of a wide one: its bend across the plane it stands in, kpc from its middle (mass.ts, composite). `up`: the way of that plane's second axis. */
  field?: Field; up?: Vector3;
  table?: RayTable;
}
export interface Bent {
  to: Vector3 | null;
  gain: number;
  by: 'straight' | 'cheap' | 'exact';
}
export interface Image {   at: Vector3; gain: number; /** Seconds after the first image; for compact things only. */ later: number | null }

const add = (a: Vector3, b: Vector3, k = 1): Vector3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: Vector3) => Math.sqrt(dot(a, a)), times = (a: Vector3, k: number): Vector3 => [a[0] * k, a[1] * k, a[2] * k], unit = (a: Vector3) => times(a, 1 / len(a));
const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const across = (d: Vector3): [Vector3, Vector3] => { const x = unit(cross(d, Math.abs(d[0]) < .7 ? [1, 0, 0] : [0, 1, 0])); return [x, cross(d, x)]; };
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
  if (b <= 3 * Math.sqrt(3)) return turn < Math.PI / 2 ? null : integrate(u => [1 / Math.sqrt(q - u * u + 2 * u * u * u)], 0, u0, 1e-11)[0]!;
  let lo = 0, hi = 1 / 3;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (q - m * m + 2 * m * m * m > 0) lo = m; else hi = m; }
  const top = (lo + hi) / 2;
  const from = (u: number) => integrate(v => { const x = top - v * v; return [2 / Math.sqrt(Math.max(top + x - 2 * (top * top + top * x + x * x), 1e-300))]; }, 0, Math.sqrt(Math.max(top - u, 0)), 1e-11)[0]!;
  const whole = from(0), part = u0 >= top ? 0 : from(u0);
  return turn < Math.PI / 2 ? whole + part : whole - part;
}
export const cheapSweep = (r: number, turn: number) => Math.PI - turn + 2 * (1 + Math.cos(turn)) / (r * Math.sin(turn));

interface Ray { p: Vector3; d: Vector3 }
type LensFault = { kind: 'metric'; id: string; message: string } | { kind: 'eye'; id: string; message: string };
export class Lenses {
  private constructor(readonly masses: readonly Mass[], readonly pixel: number) {}
  static create(masses: readonly Mass[], pixel: number): Result<Lenses, LensFault> {
    for (const m of masses) if (m.metric?.spin || m.metric?.charge) {
      return failed({ kind: 'metric', id: m.id, message: m.id + ': turning and charged holes are not built' });
    }
    return succeeded(new Lenses(masses, pixel));
  }
  private past(ray: Ray, m: Mass, way: { by: Bent['by'] }): Result<Ray | null, LensFault> {
    const away = add(ray.p, m.at, -1), ahead = -dot(away, ray.d);
    if (m.field) {
      if (ahead <= 0) return succeeded(ray);
      const at = add(ray.p, ray.d, ahead), z = unit(m.at), y0 = m.up ?? across(z)[1], x = unit(cross(y0, z)), y = cross(z, x), off = add(at, m.at, -1), { alpha } = m.field([dot(off, x) / KPC_M, dot(off, y) / KPC_M]);
      if (alpha[0] || alpha[1]) way.by = way.by === 'exact' ? 'exact' : 'cheap';
      return succeeded({ p: at, d: unit(add(add(ray.d, x, -alpha[0]), y, -alpha[1])) });
    }
    if (!m.kg) return succeeded(ray);
    const g = gravityRadius(m.kg), r = len(away) / g, e1 = unit(away), side = add(ray.d, e1, -dot(ray.d, e1)), s = len(side), turn = Math.atan2(s, -dot(ray.d, e1));
    if (r <= 3 && m.metric?.kind === 'hole') {
      return failed({ kind: 'eye', id: m.id, message: m.id + ': the eye must stand outside 3 GM/c^2' });
    }
    if (s < 1e-14) return succeeded(m.metric?.kind === 'hole' && turn < 1 ? null : ray);
    const b = r * s, near = m.metric?.kind === 'hole' && b < exactWithin(this.pixel) && (ahead > 0 || r < exactWithin(this.pixel));
    const round = near ? m.table ? m.table.round(turn, r) : sweep(r, turn) : cheapSweep(r, turn);
    if (round === null) return succeeded(null);
    way.by = near || way.by === 'exact' ? 'exact' : 'cheap';
    const e2 = times(side, 1 / s), c = Math.cos(round), n = Math.sin(round), d: Vector3 = add(times(e1, c), e2, n), out: Vector3 = add(times(e1, n), e2, -c);
    return succeeded({ p: add(m.at, out, b * g / (near ? Math.sqrt(1 - 2 / r) : 1)), d });
  }
  private run(d: Vector3, far: number): Result<{ ray: Ray | null; by: Bent['by'] }, LensFault> {
    let ray: Ray | null = { p: [0, 0, 0], d: unit(d) }; const way = { by: 'straight' as Bent['by'] };
    const row = this.masses.map(m => ({ m, s: dot(m.at, ray!.d) })).filter(x => x.s < far).sort((a, b) => a.s - b.s);
    for (const { m } of row) {
      const next = this.past(ray, m, way);
      if (!next.ok) return next;
      ray = next.value;
      if (!ray) break;
    }
    return succeeded({ ray, by: way.by });
  }
  from(d: Vector3): Result<Vector3 | null, LensFault> {
    const traced = this.run(d, Infinity);
    return traced.ok ? succeeded(traced.value.ray?.d ?? null) : traced;
  }
  bend(d: Vector3): Result<Bent, LensFault> {
    const traced = this.run(d, Infinity);
    if (!traced.ok) return traced;
    const { ray, by } = traced.value;
    if (!ray) return succeeded({ to: null, gain: 0, by: 'exact' });
    if (by === 'straight') return succeeded({ to: d, gain: 1, by });
    const gain = this.spread(d, q => this.from(q));
    return gain.ok ? succeeded({ to: ray.d, gain: gain.value, by }) : gain;
  }
  private spread(d: Vector3, to: (d: Vector3) => Result<Vector3 | null, LensFault>): Result<number, LensFault> {
    const z = unit(d), h = Math.min(this.pixel / 4, 1e-6), at: [Vector3, Vector3][] = [];
    for (const axis of across(z)) {
      const p = to(unit(add(z, axis, h))), q = to(unit(add(z, axis, -h)));
      if (!p.ok) return p;
      if (!q.ok) return q;
      if (!p.value || !q.value) return succeeded(0);
      at.push([p.value, q.value]);
    }
    const [a, b] = at.map(([p, q]) => times(add(p!, q!, -1), 1 / (2 * h))) as [Vector3, Vector3], area = len(cross(a, b));
    return succeeded(Math.min(1 / Math.max(area, 1e-9), 1e9));
  }
  images(at: Vector3, least = 1e-4): Result<Image[], LensFault> {
    const D = len(at), straight = unit(at), found: Image[] = [];
    const miss = (d: Vector3): Result<Vector3 | null, LensFault> => {
      const traced = this.run(d, dot(at, unit(d)) * (1 - 1e-12));
      if (!traced.ok) return traced;
      const { ray } = traced.value;
      if (!ray) return succeeded(null);
      const o = add(at, ray.p, -1);
      return succeeded(times(add(o, ray.d, -dot(o, ray.d)), 1 / D));
    };
    const behind = this.masses.filter(m => dot(m.at, straight) < D && dot(m.at, straight) > -D), starts: Vector3[] = [straight];
    for (const m of behind) {
      const z = unit(m.at), side = add(straight, z, -dot(straight, z)), x = len(side) > 1e-13 ? unit(side) : across(z)[0], beta = Math.atan2(len(side), dot(straight, z)), l = len(m.at), ring = m.kg ? Math.sqrt(4 * gravityRadius(m.kg) * Math.max(D - l, 0) / (l * D)) : 0;
      const q = Math.sqrt(beta * beta + 4 * ring * ring);
      if (ring) for (const t of [(beta + q) / 2, (beta - q) / 2]) starts.push(add(times(z, Math.cos(t)), x, Math.sin(t)));
      else for (const t of [-3, -1, 1, 3]) starts.push(unit(add(z, x, t * Math.max(beta, 5e-6))));
    }
    for (const start of starts) {
      const initial = miss(start);
      if (!initial.ok) return initial;
      let d = start, f = initial.value, ok = false;
      for (let i = 0; i < 60 && f; i++) {
        if (len(f) < 1e-6 * this.pixel) { ok = true; break; }
        const [x, y] = across(d), h = Math.max(1e-3 * len(f), 1e-13), left = miss(unit(add(d, x, h))), right = miss(unit(add(d, y, h)));
        if (!left.ok) return left;
        if (!right.ok) return right;
        const a = left.value, b = right.value;
        if (!a || !b) break;
        const A = [dot(add(a, f, -1), x) / h, dot(add(b, f, -1), x) / h, dot(add(a, f, -1), y) / h, dot(add(b, f, -1), y) / h] as const, det = A[0] * A[3] - A[1] * A[2], u = dot(f, x), v = dot(f, y);
        let dx = -(A[3] * u - A[1] * v) / det, dy = -(A[0] * v - A[2] * u) / det; if (!Number.isFinite(dx + dy)) break;
        let next: Vector3 | null = null, g: Vector3 | null = null;
        for (let k = 0; k < 30; k++, dx /= 2, dy /= 2) {
          next = unit(add(add(d, x, dx), y, dy));
          const moved = miss(next);
          if (!moved.ok) return moved;
          g = moved.value;
          if (g && len(g) < len(f)) break;
          g = null;
        }
        if (!g) { ok = len(f) < 1e-3 * this.pixel; break; }
        d = next!; f = g;
      }
      if (!ok || found.some(o => len(add(o.at, d, -1)) < 1e-3 * this.pixel)) continue;
      const spread = this.masses.length ? this.spread(d, q => {
        const m = miss(q);
        return m.ok ? succeeded(m.value ? add(straight, m.value, -1) : null) : m;
      }) : succeeded(1);
      if (!spread.ok) return spread;
      const gain = spread.value;
      if (gain >= least) found.push({ at: d, gain, later: this.travelS(d, at) });
    }
    const first = Math.min(...found.map(f => f.later ?? 0));
    return succeeded(found.map(f => ({ ...f, later: f.later === null ? null : f.later - first })).sort((a, b) => b.gain - a.gain));
  }
  private travelS(d: Vector3, at: Vector3): number | null {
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
