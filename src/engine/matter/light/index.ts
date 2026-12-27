/**
 * Twin of matter-light.wgsl: light leaving a surface.
 * - Mirror part: slopes spread as Trowbridge and Reitz (1975) have it, hidden slopes after Smith in Heitz's joined form (2014), Fresnel after Schlick (1994).
 * - The part from inside is a Lambert surface seen through its own clear front twice, so that both together never send back more than came.
 * - Wet ground: light turned round under the water's surface meets the ground again (Lekner and Dorf 1988, their simplest case).
 * - A thin thing (leaf, cloth, wing) sends back and lets through what two streams of light in its thickness leave (Kubelka and Munk 1931), evenly to all sides.
 * - Heat: what is neither sent back nor let through is given off (Kirchhoff).
 */
import { SUBSTANCES } from '../surface/substances';
import { substanceFloats } from '../table';
import { NONE, type Matter, type Substance, type V3 } from '../../../core/matter/types';
import type { Bands } from '../../../core/light/bands';

type Light = [number, number, number];
export interface Skin { n: V3; rough: number; sent: Light; front: number; mirror: Light; open: number; warm: Light; clear: number; through: Light }
const WATER_INDEX = 1.33, LEAST_ROUGH = 0.02;
const each = (f: (c: 0 | 1 | 2) => number): Light => [f(0), f(1), f(2)];
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (x: number) => Math.min(Math.max(x, 0), 1);
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mirrorFront = (index: number) => ((index - 1) / (index + 1)) ** 2;
const first = (v: readonly number[], at: number): Light => [v[at]!, v[at + 1]!, v[at + 2]!];

/** What a layer of a substance, `thick` m, sends back and lets through: twin of thin_layer. */
export function thinLayer(s: { sent: Light; metal: number; loss: Light; scatter: number }, thick: number): { back: Light; through: Light } {
  if (s.metal > 0.5 || s.scatter <= 0 && s.loss.every(x => x <= 0)) return { back: s.sent, through: [0, 0, 0] };
  const one = (c: 0 | 1 | 2) => { const S = Math.max(s.scatter, 1e-3 * s.loss[c], 1e-6), a = 1 + s.loss[c] / S, b = Math.max(Math.sqrt(a * a - 1), 0.01), e = Math.exp(-b * S * thick), under = a + b - (a - b) * e * e; return [(1 - e * e) / under, 2 * b * e / under] as const; };
  return { back: each(c => one(c)[0]), through: each(c => one(c)[1]) };
}

export function matterSkin(m: Matter, bands: Bands, substances: readonly Substance[] = SUBSTANCES): Skin {
  const read = (row: number) => { const f = substanceFloats(substances[row]!, bands); return { sent: first(f, 0), index: f[3]!, mirror: first(f, 4), metal: f[7]!, loss: first(f, 8), scatter: f[11]!, warm: first(f, 12) }; };
  let sent: Light = [0, 0, 0], mirror: Light = [0, 0, 0], warm: Light = [0, 0, 0], through: Light = [0, 0, 0], front = 0, metal = 0;
  m.sub.forEach((row, i) => {
    const w = m.share[i]!;
    if (row === NONE || w <= 0) return;
    const s = read(row), more = (a: Light, b: Light) => each(c => a[c] + w * b[c]);
    if (m.thickM > 0) { const l = thinLayer(s, m.thickM); sent = more(sent, l.back); through = more(through, l.through); warm = more(warm, each(c => s.warm[c] + s.sent[c] - l.back[c] - l.through[c])); }
    else { sent = more(sent, s.sent); warm = more(warm, s.warm); }
    mirror = more(mirror, s.mirror);
    metal += w * s.metal; front += w * (1 - s.metal) * mirrorFront(s.index);
  });
  if (m.film !== NONE && m.filmUm > 0) {
    const f = read(m.film), past = each(c => Math.exp(-2e-6 * m.filmUm * (f.loss[c] + f.scatter))), bare = (past[0] + past[1] + past[2]) / 3, s = sent, k = mirror, h = warm;
    sent = each(c => mix(f.sent[c], s[c], past[c])); mirror = each(c => k[c] * past[c]); { const t = through; through = each(c => t[c] * past[c]); } warm = each(c => mix(f.warm[c], h[c], past[c]));
    metal *= bare; front = mix(mirrorFront(f.index), front, bare);
  }
  const clear = 1 - metal, wet = unit(m.wet), seen = each(c => mix(sent[c], sent[c] / (WATER_INDEX ** 2 * (1 - sent[c]) + sent[c]), wet) * Math.max(m.shade, 0));
  return { n: m.n, rough: Math.min(Math.max(m.rough * (1 - 0.7 * wet), LEAST_ROUGH), 1), sent: each(c => unit(seen[c])), front: mix(front, clear * mirrorFront(WATER_INDEX), wet),
    mirror: each(c => Math.min(mirror[c], metal)), open: unit(m.open), warm: each(c => unit(warm[c] + sent[c] - seen[c])), clear, through: each(c => Math.min(Math.max(through[c], 0), Math.max(1 - seen[c], 0))) };
}

const grow = (cosine: number) => (1 - unit(cosine)) ** 5;
const glass = (s: Skin, cosine: number) => s.front + (s.clear - s.front) * grow(cosine);
const metalAt = (s: Skin, c: 0 | 1 | 2, cosine: number) => s.mirror[c] + (1 - s.clear - s.mirror[c]) * grow(cosine);
const past = (s: Skin, cosine: number) => 1 - glass(s, cosine) / Math.max(s.clear, 1e-3);

export function matterSun(s: Skin, to: V3, width: number, out: V3): Light {
  const l = dot(s.n, to), v = Math.max(dot(s.n, out), 1e-3);
  if (l <= 0) return each(c => s.through[c] * past(s, -l) * past(s, v) * -l / Math.PI);
  const a2 = Math.min(s.rough + 0.5 * width, 1) ** 2, h = each(i => to[i] + out[i]), len = Math.hypot(...h);
  const nh = unit(dot(s.n, h) / len), d = nh * nh * (a2 - 1) + 1, spread = a2 / (Math.PI * d * d), hv = dot(h, out) / len;
  const hidden = 0.5 / (l * Math.sqrt(v * v * (1 - a2) + a2) + v * Math.sqrt(l * l * (1 - a2) + a2));
  return each(c => (s.sent[c] * past(s, l) * past(s, v) / Math.PI + (metalAt(s, c, hv) + glass(s, hv)) * spread * hidden) * l);
}

export function matterSky(s: Skin, light: V3, out: V3): Light {
  const v = dot(s.n, out);
  return each(c => light[c] * s.open / Math.PI * (s.sent[c] * past(s, v) + metalAt(s, c, v) + glass(s, v)));
}
/** Of an even sky that gives `light` on the far side of a thin thing. */
export const matterSkyBehind = (s: Skin, light: V3, out: V3): Light => each(c => light[c] * s.open / Math.PI * s.through[c] * past(s, dot(s.n, out)));
