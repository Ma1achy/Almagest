/** The pictures of the air as things on a site: x east, y north, z up, metres, the eye of the picture over its middle. The sky itself is the giants'. */
import { onSite, type KindScene } from '../../engine/scene';
import { after, animalAt, sizeTurn, type Animal, type Part } from '../kind';
import type { Aloft } from './aloft';
import { herd } from './herd.ts';
import { rnd } from './maker.ts';
import { type Guests, PICTURES, type Picture, SKY_SUN, wind } from './pictures.ts';
import { SEATS } from './sizes';

type V3 = readonly [number, number, number];
const rad = Math.PI / 180, HERE = onSite(0, [0, 0, 0], 0).place;
/** Rows: the body's forward, left and up in east, north, up. yaw from north to east. By `axes` of draw.py. */
function axes(yaw: number, pitch: number, roll: number): [V3, V3, V3] {
  const y = yaw * rad, p = pitch * rad, r = roll * rad, f: V3 = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)], m = Math.hypot(f[0], f[1]), l: V3 = [-f[1] / m, f[0] / m, 0], u: V3 = [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]], c = Math.cos(r), s = Math.sin(r);
  return [f, [0, 1, 2].map(k => c * l[k]! + s * u[k]!) as unknown as V3, [0, 1, 2].map(k => c * u[k]! - s * l[k]!) as unknown as V3];
}
/** Axes for a guest whose upright follows the skin. */
function onto(n0: V3, spin: number): [V3, V3, V3] {
  const l = Math.hypot(...n0), n = n0.map(v => v / l) as unknown as V3, z: V3 = Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0], x = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], a0 = x(n, z), m = Math.hypot(...a0), a = a0.map(v => v / m) as unknown as V3, b = x(n, a), c = Math.cos(spin), s = Math.sin(spin), f = [0, 1, 2].map(k => a[k]! * c + b[k]! * s) as unknown as V3;
  return [f, x(n, f), n];
}
export interface InAir { body: Aloft; /** m, from the eye. */ at: V3; axes: [V3, V3, V3]; size: number; /** Of the picture, for its guests. */ key?: string; guests?: readonly Guests[] }
/** Everyone in a picture at a moment, s. */
export function inPicture(name: string, t = 0): InAir[] {
  const p: Picture = PICTURES[name]!, c = p.cam, by = ([d, az, up]: V3): V3 => { const a = (c[3] + az) * rad; return [c[0] + d * Math.sin(a), c[1] + d * Math.cos(a), c[2] + up]; }, off = (v: V3): V3 => v.map((x, k) => (x - c[k]!) * 1e3) as unknown as V3, out: InAir[] = [], r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  for (const { by: b, ...h } of p.herds) for (const a of herd({ spread: [10, 6, 2], wind: wind(), seed: 1, ...h, at: [...by(b)] }, t)) out.push({ body: { kind: a.kind, seed: a.seed, t: r4(a.t), wind: a.wind, fold: a.fold, glow: a.glow }, at: off([a.x, a.y, a.z]), axes: axes(a.yaw, a.pitch, a.roll), size: a.size });
  (p.more ?? []).forEach((m, i) => out.push({ body: { kind: m.kind, seed: m.seed, t: r4((m.t ?? 0) + t), wind: m.wind ?? [0, 0], fold: m.fold ?? 0, gust: m.gust ?? 1, glow: m.glow ?? 1 }, at: off(by(m.by)), axes: axes(c[3] + m.turn, m.pitch ?? 0, m.roll ?? 0), size: m.size ?? 1, ...m.guests && { guests: m.guests, key: `${name} ${i}` } }));
  // Those that live on a great skin stand where its maker's own seats are; which of four sorts, how large and how they are turned is chance.
  for (const host of [...out]) host.guests?.forEach((g, q) => {
    const seats = SEATS[`${host.key} ${q}`]; if (!seats) return;
    const raw = atob(seats.at), n = raw.length / 12, v = (i: number, k: number) => ((raw.charCodeAt(12 * i + 2 * k) | raw.charCodeAt(12 * i + 2 * k + 1) << 8) << 16 >> 16) / 32767, turn = (d: V3): V3 => [0, 1, 2].map(k => d[0] * host.axes[0][k]! + d[1] * host.axes[1][k]! + d[2] * host.axes[2][k]!) as unknown as V3;
    for (let i = 0; i < n; i++) {
      const w = turn([v(i, 0) * seats.long, v(i, 1) * seats.long, v(i, 2) * seats.long]), a = onto([v(i, 3), v(i, 4), v(i, 5)], 6.28 * rnd(g.seed, i, 1));
      out.push({ body: { kind: g.kind, seed: 1 + Math.floor(4 * rnd(g.seed, i, 2)), t: host.body.t, wind: [0, 0], glow: host.body.glow }, at: host.at.map((x, k) => x + w[k]! * host.size) as unknown as V3, axes: a.map(turn) as [V3, V3, V3], size: g.size * (.45 + 1.1 * rnd(g.seed, i, 3) ** 2) });
    }
  });
  return out;
}
export function airScene(name: string): KindScene<Animal, Part> {
  const p = PICTURES[name]!, [, , , az, el, fov] = p.cam, [sunEl, sunAz] = SKY_SUN[p.sky]!, a = az * rad, e = el * rad; let made: KindScene<Animal, Part>['items'] | undefined;
  return {
    name, heavy: true, like: [`cloud-life-images/final/${name}`], eye: [0, 0, 0], to: [100 * Math.sin(a) * Math.cos(e), 100 * Math.cos(a) * Math.cos(e), 100 * Math.sin(e)], fovDeg: 2 / rad * Math.atan(Math.tan(fov * rad / 2) * 9 / 16), sun: { heightDeg: sunEl, azimuthDeg: sunAz },
    get items() { return made ??= inPicture(name).map((x, n) => { const [f, l, u] = x.axes, { turn } = sizeTurn([f[0], l[0], u[0], 0, f[1], l[1], u[1], 0, f[2], l[2], u[2], 0]); return animalAt(n, { frame: HERE.frame, offset: [...x.at], turn: after(HERE.turn, turn) }, { design: x.body.kind, pose: '', aloft: x.body }, { size: x.size, seenM: 4e5 }); }); },
  };
}
