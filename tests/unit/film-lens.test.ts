/** The glare, red halo and grain of the old films (graph/film-lens.ts), through the engine's own image pyramid (shaders/photometric/look.wgsl), against the kernels of the old programs. */
import { expect, it } from 'vitest';
import pyramid from '../../src/shaders/photometric/look.wgsl?raw';
import shader from '../../src/shaders/photometric/sky-and-lensing/look.wgsl?raw';
import { lensNumbers, lensWeights, levelBlur, type FilmLens } from '../../src/graph/film-lens';
import { LOOKS, OLD_FILMS, lookLevels, type OldFilm } from '../../src/graph/looks';
import type { BodyScene } from '../../src/photometric/body/scene';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { LOOK_FLOATS, lookUniform } from '../../src/photometric/gpu/look';
import { besideLook } from '../../src/photometric/observe/scene-exposure';
import { channelBands } from '../../src/photometric/spectra';
import { defaultSessionState } from '../../src/session/renderer-session';

interface Pic { w: number; h: number; v: Float64Array }
const pic = (w: number, h: number, f: (x: number, y: number) => number): Pic => { const v = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) v[y * w + x] = f(x, y); return { w, h, v }; };
/** textureSampleLevel with a linear sampler held to the edge. */
function tap(p: Pic, u: number, v: number): number {
  const x = u * p.w - .5, y = v * p.h - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, at = (a: number, b: number) => p.v[Math.min(p.h - 1, Math.max(0, b)) * p.w + Math.min(p.w - 1, Math.max(0, a))]!;
  return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
}
const TAPS = [.125, .375, .375, .125];
/** `first` and `down` of look.wgsl, on one channel. */
function spread(p: Pic, levels: number): Pic[] {
  const half = [Math.ceil(p.w / 2), Math.ceil(p.h / 2)] as const, out = [pic(...half, (x, y) => { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += TAPS[i]! * TAPS[j]! * p.v[Math.min(p.h - 1, Math.max(0, 2 * y + j - 1)) * p.w + Math.min(p.w - 1, Math.max(0, 2 * x + i - 1))]!; return s; })];
  for (let l = 1; l < levels; l++) { const from = out[l - 1]!, w = Math.max(1, half[0] >> l), h = Math.max(1, half[1] >> l), dx = .75 / from.w, dy = .75 / from.h; out.push(pic(w, h, (x, y) => { const u = (x + .5) / w, v = (y + .5) / h; return .25 * (tap(from, u - dx, v - dy) + tap(from, u + dx, v + dy) + tap(from, u + dx, v - dy) + tap(from, u - dx, v + dy)); })); }
  return out;
}
/** `up`, with one weight a level. */
function gathered(blur: Pic[], w: number[]): Pic {
  let above: Pic | undefined; const n = blur.length;
  for (let j = n - 2; j >= 0; j--) { const here = blur[j]!, was = above; above = pic(here.w, here.h, (x, y) => { const u = (x + .5) / here.w, v = (y + .5) / here.h; return (was ? tap(was, u, v) : w[n - 1]! * tap(blur[n - 1]!, u, v)) + w[j]! * here.v[y * here.w + x]!; }); }
  return above!;
}
const levelsOf = (h: number) => lookLevels(h) + Math.max(0, Math.min(2, Math.floor(Math.log2(h / 2)) + 1 - lookLevels(h)));
/** An old kernel, every lobe made whole over a picture mirrored at its edges, as the old programs had it. */
function thrown(p: Pic, at: readonly (readonly [number, number])[], kernels: { f: (r2: number) => number; share: number }[]): number[] {
  const W = 2 * p.w, H = 2 * p.h, all = kernels.map(({ f }) => { let t = 0; for (let y = -p.h; y < p.h; y++) for (let x = -p.w; x < p.w; x++) t += f(x * x + y * y); return t; });
  return at.map(([px, py]) => { let s = 0; for (let y = -p.h; y < p.h; y++) { const b = ((py + y) % H + H) % H, j = b < p.h ? b : H - 1 - b; for (let x = -p.w; x < p.w; x++) { const a = ((px + x) % W + W) % W, i = a < p.w ? a : W - 1 - a, r2 = x * x + y * y; let k = 0; kernels.forEach((q, n) => { k += q.share * q.f(r2) / all[n]!; }); s += k * p.v[j * p.w + i]!; } } return s; });
}
const gauss = (s: number) => (r2: number) => Math.exp(-r2 / (2 * s * s)), kernelsOf = (l: FilmLens, s: number) => l.lobes.map(([a, share, power]) => ({ share, f: power === undefined ? gauss(a * s) : (r2: number) => (1 + r2 / (a * s) ** 2) ** -power }));
const W = 480, H = 300, S = H / 1000;
/** A bright sky over dark land, a lamp, a sun low in the haze and a dark thing before the sky. */
const scene = pic(W, H, (x, y) => Math.hypot(x - 330.5, y - 118.5) < 4 ? 60 : Math.hypot(x - 90.5, y - 230.5) < 1.2 ? 30 : Math.abs(x - 200) < 14 && y > 40 && y < 170 ? .02 : y < 150 ? .9 + .5 * Math.exp(-((x - 330) ** 2 + (y - 118) ** 2) / 2500) : .06 + .04 * Math.sin(x / 9) * Math.sin(y / 7));
const POINTS = [[200, 60], [200, 120], [195, 160], [188, 100], [330, 126], [330, 140], [344, 119], [300, 119], [360, 170], [330, 152], [330, 160], [330, 190], [330, 250], [90, 235], [96, 231], [90, 250], [20, 290], [470, 10], [470, 290], [240, 155], [240, 151], [120, 152], [60, 200], [150, 280]] as const;
const FILMS = ['living-ground', 'other-life', 'cinematic-light', 'photo-real', 'planet-lava', 'planet-giants', 'landforms', 'landforms-water', 'rock-world'] as const;

it('knows how wide each level of the pyramid is', () => {
  const p = pic(512, 512, (x, y) => x === 255 && y === 255 ? 1 : 0), blur = spread(p, 7);
  for (let l = 0; l < 5; l++) { const one = blur.map((_, j) => +(j === l)), up = gathered(blur, one), full = pic(512, 512, (x, y) => tap(up, (x + .5) / 512, (y + .5) / 512)); let t = 0, v = 0; full.v.forEach((q, i) => { t += q; v += q * ((i % 512 - 255) ** 2 + (Math.floor(i / 512) - 255) ** 2) / 2; }); expect(t).toBeCloseTo(1, 2); expect(v / t / levelBlur(l), `level ${l}`).toBeGreaterThan(.9); expect(v / t / levelBlur(l), `level ${l}`).toBeLessThan(1.12); }
});
it.each(FILMS)('throws light about as the old program of %s did', name => {
  const lens = (OLD_FILMS[name] as OldFilm).lens!, n = levelsOf(H), { stays, weights } = lensWeights(lens, H, n); expect(stays + weights.reduce((a, b) => a + b, 0)).toBeCloseTo(lens.lobes.reduce((t, l) => t + l[1], 0), 6);
  const share = lensNumbers(lens, H, n, lens.glare)[0]!, sum = gathered(spread(scene, n), weights.map(w => w / (1 - stays))), old = thrown(scene, POINTS, kernelsOf(lens, S)); let worst = 0;
  POINTS.forEach(([x, y], i) => { const at = scene.v[y * W + x]!, was = at * (1 - lens.glare) + lens.glare * old[i]!, is = at * (1 - share) + share * tap(sum, (x + .5) / W, (y + .5) / H), stops = Math.log2((is + .004) / (was + .004)); worst = Math.max(worst, Math.abs(stops)); if (process.env.SHOW) console.log('GLARE', name, x, y, at.toFixed(3), was.toFixed(4), is.toFixed(4), stops.toFixed(3)); });
  expect(worst).toBeLessThan(.2);
}, 60000);
it('brings light back red round what is bright', () => {
  const [, , , , red, a, b, near] = lensNumbers((OLD_FILMS['cinematic-light'] as OldFilm).lens!, H, 7, .012) as [number, number, number, number, number, number, number, number]; expect(red).toBe(.003);
  const blur = spread(scene, 7), read = (x: number, y: number, l: number) => { const u = (x + .5) / W, v = (y + .5) / H, j = Math.floor(l); return tap(blur[j]!, u, v) * (1 - l + j) + tap(blur[j + 1]!, u, v) * (l - j); }, at = [[330, 124], [330, 128], [340, 119], [330, 135], [92, 232]] as const, old = thrown(scene, at, [{ f: r2 => gauss(5 * S)(r2) + .25 * gauss(13 * S)(r2), share: 1 }]);
  at.forEach(([x, y], i) => { const is = near * read(x, y, a) + (1 - near) * read(x, y, b); if (process.env.SHOW) console.log('HALO', x, y, old[i]!.toFixed(3), is.toFixed(3)); expect(Math.abs(red * (is - old[i]!))).toBeLessThan(.012); });
});
it('takes a share of glare and a fall-off from the scene, where its picture had its own', () => {
  const o = defaultSessionState(800, 500).obs, bands = { channels: channelBands(o), z: 0 }, of = (printed: BodyScene['printed']) => lookUniform(LOOKS.gallery, 1000, 1, undefined, besideLook({ ...systemOf('mars-globe')!, film: 'cinematic-light', printed }, { ...o, look: 'gallery' }, bands)), a = of({}), b = of({ glare: .024, corners: .8 });
  expect(b[80]! / a[80]!).toBeCloseTo(2, 5); expect(b[59]! - a[59]!).toBeCloseTo(-.8, 5); expect(a[59]).toBeCloseTo(1.5, 5);
});
it('gives the looks for galaxies nothing of it, and a telescope that throws light itself no second glare', () => {
  const film = { ...LOOKS.world, film: 'cinematic-light' as const }; expect([...lookUniform(LOOKS.gallery, 900, 1).slice(64)]).toEqual(Array(LOOK_FLOATS - 64).fill(0));
  const on = lookUniform(LOOKS.gallery, 900, 1, undefined, film), off = lookUniform(LOOKS.gallery, 900, 1, undefined, film, undefined, true); expect(on).toHaveLength(LOOK_FLOATS); expect(on[80]).toBeGreaterThan(.008); expect(on[80]).toBeLessThanOrEqual(.0121); expect(off[80]).toBe(0); expect(off[82]).toBeCloseTo(.008, 6);
  // Without a share of a world the step up is the one it was.
  expect(pyramid).toContain('var w = step_.weight.xz;'); expect(pyramid).toContain('if (film > 0. && look.lens.x > 0.) { w = mix(w,step_.film.xy,film); }'); expect(pyramid).toContain('var most = 6e4;'); expect(shader).toContain('if (look.lens.x <= 0.0) { return c * layers; }');
});
it('has a grain as wide and as strong as the old one', () => {
  // film_dice in whole numbers of 32 bits, which the shader's interpreter does not keep.
  const n = 96, m = Math.imul, dice = (qx: number, qy: number): number[] => {
    let x = m(qx, 1664525) + 1013904223 | 0, y = m(qy, 1664525) + 1013904223 | 0, z = m(0x5eed, 1664525) + 1013904223 | 0;
    x = x + m(y, z) | 0; y = y + m(z, x) | 0; z = z + m(x, y) | 0; x ^= x >>> 16; y ^= y >>> 16; z ^= z >>> 16; x = x + m(y, z) | 0; y = y + m(z, x) | 0; z = z + m(x, y) | 0;
    return [x, y, z, x ^ (y >>> 7) ^ (z << 9)].map(k => ((k & 255) + (k >>> 8 & 255) + (k >>> 16 & 255) + (k >>> 24) - 510) / 147.8);
  }, dots = Array.from({ length: (n + 1) ** 2 }, (_, i) => dice(i % (n + 1), Math.floor(i / (n + 1)))), out = Array.from({ length: n * n }, (_, i) => { const x = i % n + 1, y = Math.floor(i / n) + 1; return [0, 1, 2, 3].map(c => .5 * (dots[y * (n + 1) + x]![c]! + dots[y * (n + 1) + x - 1]![c]! + dots[(y - 1) * (n + 1) + x]![c]! + dots[(y - 1) * (n + 1) + x - 1]![c]!)); });
  for (const line of ['let h = pcg3d_sky(u32(q.x), u32(q.y), 0x5eedu);', 'vec4u(h, h.x ^ (h.y >> 7u) ^ (h.z << 9u))', '(b - 510.0) / 147.8', '0.5 * (film_dice(q) + film_dice(q - vec2i(1, 0)) + film_dice(q - vec2i(0, 1)) + film_dice(q - vec2i(1, 1)))']) expect(shader).toContain(line);
  const mean = (f: (x: number, y: number) => number) => { let t = 0; for (let y = 1; y < n; y++) for (let x = 1; x < n; x++) t += f(x, y); return t / (n - 1) ** 2; }, v = (c: number, x: number, y: number) => out[y * n + x]![c]!;
  for (let c = 0; c < 4; c++) { expect(Math.abs(mean((x, y) => v(c, x, y)))).toBeLessThan(.08); expect(mean((x, y) => v(c, x, y) ** 2)).toBeCloseTo(1, 0); expect(Math.abs(mean((x, y) => v(c, x, y) * v(c, x - 1, y)) - .47)).toBeLessThan(.1); }
  expect(Math.abs(mean((x, y) => v(0, x, y) * v(3, x, y)))).toBeLessThan(.08);
});
