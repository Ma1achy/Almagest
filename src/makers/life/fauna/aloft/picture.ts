// source: cloud/cloud-life views.py, clip.py
import type { Affine } from '../plans/kit';
import type { Aloft } from './index';
import { herd } from './herd.ts';
import { rnd } from './maker.ts';
import { type Guests, PICTURES, type Picture, wind } from './pictures.ts';
import { SEATS } from './sizes';

type V3 = readonly [number, number, number];
type Metres = number;
type Seconds = number;
type MetresPerS = number;
type Degrees = number;
const rad = Math.PI / 180;
const v3 = (f: (k: 0 | 1 | 2) => number): V3 => [f(0), f(1), f(2)];
// source: cloud/cloud-life draw.py axes
function axes(yaw: Degrees, pitch: Degrees, roll: Degrees): [V3, V3, V3] {
  const y = yaw * rad, p = pitch * rad, r = roll * rad;
  const f: V3 = [Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)];
  const m = Math.hypot(f[0], f[1]);
  const l: V3 = [-f[1] / m, f[0] / m, 0];
  const u: V3 = [f[1] * l[2] - f[2] * l[1], f[2] * l[0] - f[0] * l[2], f[0] * l[1] - f[1] * l[0]];
  const c = Math.cos(r), s = Math.sin(r);
  return [f, v3(k => c * l[k] + s * u[k]), v3(k => c * u[k] - s * l[k])];
}
function onto(n0: V3, spin: number): [V3, V3, V3] {
  const l = Math.hypot(...n0), n = v3(k => n0[k] / l);
  const z: V3 = Math.abs(n[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
  const x = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const a0 = x(n, z), m = Math.hypot(...a0), a = v3(k => a0[k] / m);
  const b = x(n, a), c = Math.cos(spin), s = Math.sin(spin);
  const f = v3(k => a[k] * c + b[k] * s);
  return [f, x(n, f), n];
}
export interface InAir {
  body: Aloft;
  at: readonly [Metres, Metres, Metres];
  axes: [V3, V3, V3];
  size: number;
  key?: string;
  guests?: readonly Guests[];
}
export function inPicture(name: string, tS: Seconds = 0): InAir[] {
  const p: Picture = PICTURES[name]!, c = p.cam;
  const by = ([d, az, up]: V3): V3 => {
    const a = (c[3] + az) * rad;
    return [c[0] + d * Math.sin(a), c[1] + d * Math.cos(a), c[2] + up];
  };
  const off = (v: V3): V3 => v3(k => (v[k] - c[k]) * 1e3);
  const out: InAir[] = [], r4 = (x: number) => Math.round(x * 1e4) / 1e4;
  for (const { by: b, ...h } of p.herds) {
    for (const a of herd({ spread: [10, 6, 2], wind: wind(), seed: 1, ...h, at: [...by(b)] }, tS)) {
      out.push({
        body: { kind: a.kind, seed: a.seed, t: r4(a.t), wind: a.wind, fold: a.fold, glow: a.glow },
        at: off([a.x, a.y, a.z]),
        axes: axes(a.yaw, a.pitch, a.roll),
        size: a.size,
      });
    }
  }
  (p.more ?? []).forEach((m, i) => out.push({
    body: {
      kind: m.kind,
      seed: m.seed,
      t: r4((m.t ?? 0) + tS),
      wind: m.wind ?? [0, 0],
      fold: m.fold ?? 0,
      gust: m.gust ?? 1,
      glow: m.glow ?? 1,
    },
    at: off(by(m.by)),
    axes: axes(c[3] + m.turn, m.pitch ?? 0, m.roll ?? 0),
    size: m.size ?? 1,
    ...m.guests && { guests: m.guests, key: `${name} ${i}` },
  }));
  for (const host of [...out]) {
    host.guests?.forEach((g, q) => {
      const seats = SEATS[`${host.key} ${q}`];
      if (!seats) return;
      const raw = atob(seats.at), n = raw.length / 12;
      const v = (i: number, k: number) =>
        ((raw.charCodeAt(12 * i + 2 * k) | raw.charCodeAt(12 * i + 2 * k + 1) << 8) << 16 >> 16) / 32767;
      const turn = (d: V3): V3 =>
        v3(k => d[0] * host.axes[0][k] + d[1] * host.axes[1][k] + d[2] * host.axes[2][k]);
      for (let i = 0; i < n; i++) {
        const w = turn([v(i, 0) * seats.long, v(i, 1) * seats.long, v(i, 2) * seats.long]);
        const a = onto([v(i, 3), v(i, 4), v(i, 5)], 6.28 * rnd(g.seed, i, 1));
        out.push({
          body: { kind: g.kind, seed: 1 + Math.floor(4 * rnd(g.seed, i, 2)), t: host.body.t, wind: [0, 0], glow: host.body.glow },
          at: v3(k => host.at[k] + w[k] * host.size),
          axes: [turn(a[0]), turn(a[1]), turn(a[2])],
          size: g.size * (.45 + 1.1 * rnd(g.seed, i, 3) ** 2),
        });
      }
    });
  }
  return out;
}
export interface ClipSpec {
  picture: string;
  rate: number;
  secs: Seconds;
  ride?: MetresPerS;
  front?: number;
  pan: readonly [rightDegPerS: Degrees, upMPerS: MetresPerS, pitchDegPerS: Degrees];
}
export const CLIPS: Readonly<Record<string, ClipSpec>> = {
  'swim': { picture: 'tarn_gorge', rate: 5, secs: 3, pan: [0.5, 0, 0.105] },
  'sail': { picture: 'fair_tower', rate: 1, secs: 3, ride: 9, front: 0.55, pan: [0, 0, 0.36] },
  'nets': { picture: 'ember_nets', rate: 6, secs: 3, pan: [0, 20, 0.09] },
};
const FEW = 40;
export function inClip(clip: string, tS: Seconds = 0): (InAir & { moves: boolean })[] {
  const c = CLIPS[clip]!, p = PICTURES[c.picture]!, all = inPicture(c.picture, tS * c.rate);
  const many = p.herds.flatMap(h => Array.from({ length: h.n }, () => h.n > FEW));
  const lead = all[many.length], own = many.length + (p.more?.length ?? 0);
  const go = (c.ride ?? 0) * tS * c.rate, f = lead?.axes[0] ?? [0, 0, 0], l = Math.hypot(f[0], f[1]) || 1;
  return all
    .map((x, i) => i > many.length && i < own && c.front
      ? { ...x, at: v3(k => x.at[k] * c.front!), size: 0.7 * x.size }
      : x)
    .map((x, i) => ({
      ...x,
      moves: i < own && !many[i],
      at: i === many.length ? x.at : [x.at[0] - go * f[0] / l, x.at[1] - go * f[1] / l, x.at[2]] as V3,
    }));
}
export function wayInClip(clip: string, n: number, moments: readonly Seconds[]): Affine[] {
  const a = inClip(clip, moments[0])[n]!;
  const on = (v: readonly number[]) => a.axes.map(e => e[0] * v[0]! + e[1] * v[1]! + e[2] * v[2]!);
  return moments.map(t => {
    const b = inClip(clip, t)[n]!;
    const [f, l, u] = b.axes.map(on);
    const d = on(b.at.map((x, k) => x - a.at[k]!)).map(x => x / a.size);
    return [f![0]!, l![0]!, u![0]!, d[0]!, f![1]!, l![1]!, u![1]!, d[1]!, f![2]!, l![2]!, u![2]!, d[2]!];
  });
}
