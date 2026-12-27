import { describe, expect, it } from 'vitest';
import {
  pixelGaussian, spatialSpeckle, SPECKLE_FRACTION, SPECKLE_RMS,
  temporalSpeckle, type Rgba, type View,
} from '../../../../speckle';

// Synthetic fixtures only: the reference photographs stay off the repo.

const W = 480, H = 300, FOCAL = 300 / (2 * Math.tan(27.5 * Math.PI / 180));
const NYQUIST = 2 / 2.354820045;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }

interface Star { dir: [number, number, number]; flux: number; rank: number }

/** Stars on the sphere near the -z axis, power-law fluxes (N(>F) ~ F^-1.5). */
function sky(count: number, seed: number): Star[] {
  const r = rng(seed);
  return Array.from({length: count}, (_, rank) => {
    const x = (r() - .5) * 1.4, y = (r() - .5) * .9, n = Math.hypot(x, y, 1);
    return {dir: [x / n, y / n, -1 / n], flux: 40 * (1 - r()) ** (-1 / 1.5), rank};
  });
}

function yaw(theta: number): View {
  // Rows right, down, back of a camera turned about its down axis.
  const c = Math.cos(theta), s = Math.sin(theta);
  return {rotation: [c, 0, -s, 0, 1, 0, s, 0, c], focal: FOCAL};
}

interface Render {
  sigma?: number; noise?: number; seed?: number;
  /** Per-star multiplier for this frame (rank jitter, popping). */
  gain?: (star: Star) => number;
  /** Add an asymmetric companion lobe to the optical response. */
  wing?: boolean;
}

/** Linear sky + PSF stars through a gamma 1/2.2 display, 8-bit. */
function render(stars: Star[], view: View, opts: Render = {}): Rgba {
  const sigma = opts.sigma ?? NYQUIST, noise = rng(opts.seed ?? 1);
  const lin = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // Smooth glow with a soft dark lane.
    const lane = 1 - .6 * Math.exp(-((((y - .4 * H) - .2 * (x - W / 2)) / 18) ** 2));
    lin[y * W + x] = (.02 + .03 * Math.exp(-((x - W / 2) ** 2 + (y - H / 2) ** 2) / (2 * 140 ** 2))) * lane;
  }
  const R = view.rotation;
  for (const star of stars) {
    const [dx, dy, dz] = star.dir;
    const right = R[0]! * dx + R[1]! * dy + R[2]! * dz, down = R[3]! * dx + R[4]! * dy + R[5]! * dz;
    const back = R[6]! * dx + R[7]! * dy + R[8]! * dz;
    if (back >= 0) continue;
    const sx = right / -back * view.focal + W / 2 - .5, sy = down / -back * view.focal + H / 2 - .5;
    const flux = star.flux * (opts.gain?.(star) ?? 1) / 255;
    const cx = Math.round(sx), cy = Math.round(sy);
    for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
      const x = cx + i, y = cy + j;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const k = y * W + x;
      const core = pixelGaussian(x - sx, sigma);
      const px = opts.wing ? .75 * core + .25 * pixelGaussian(x - sx - 1.5, sigma) : core;
      lin[k] = lin[k]! + flux * px * pixelGaussian(y - sy, sigma);
    }
  }
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const v = 255 * Math.max(lin[i]!, 0) ** (1 / 2.2) + (opts.noise ?? 1) * gauss(noise);
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = Math.round(v);
    data[4 * i + 3] = 255;
  }
  return {width: W, height: H, data};
}

function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const passes = (s: {rms: number; fraction: number}) => s.rms < SPECKLE_RMS && s.fraction < SPECKLE_FRACTION;
const stars = sky(2500, 7);
const still = yaw(0);

describe('speckle metric: spatial term', () => {
  it('passes a properly sampled star field and cancels independent detector noise', () => {
    const s = spatialSpeckle(render(stars, still, {noise: 3}), {repeat: render(stars, still, {noise: 3, seed: 2})});
    expect(s.sources).toBeGreaterThan(500);
    expect(s.raw.rms).toBeGreaterThan(3);
    expect(s.noise).toBeCloseTo(3, 1);
    expect(passes(s)).toBe(true);
  });

  it('learns an asymmetric PSF from the field', () => {
    const s = spatialSpeckle(render(stars, still, {wing: true}));
    expect(s.stars).toBeGreaterThan(100);
    // A rightward wing two pixels from the peak.
    expect(s.profile[26]).toBeGreaterThan(s.profile[22]!);
    expect(passes(s)).toBe(true);
  });

  it('estimates photographic sky noise without subtracting it from the tail count', () => {
    const s = spatialSpeckle(render(stars, still, {noise: 4}), {photo: true});
    expect(s.noise).toBeGreaterThan(3);
    expect(s.noise).toBeLessThan(5);
    expect(s.fraction).toBe(s.raw.fraction);
    expect(passes(s)).toBe(true);
  });

  it.each(['Dirac', 'hash'])('fails display-space %s corruption shared by both draws', kind => {
    function frame(seed: number) {
      const img = render(stars, still, {seed});
      const data = new Uint8ClampedArray(img.data);
      for (let i = 0; i < W * H; i++) {
        const delta = kind === 'Dirac' ? (hash(i, 1, 0) < 1 / 250 ? 40 : 0) : Math.round(12 * hash(i, 2, 0) - 6);
        for (let c = 0; c < 3; c++) data[4 * i + c]! += delta;
      }
      return {...img, data};
    }
    const s = spatialSpeckle(frame(1), {repeat: frame(2)});
    expect(passes(s)).toBe(false);
  });

  it('fails undersampled stars even when the field itself is undersampled', () => {
    const frame = render(sky(6000, 8), still, {sigma: .3});
    expect(passes(spatialSpeckle(frame))).toBe(false);
  });
});

describe('speckle metric: temporal term', () => {
  const from = yaw(0), to = yaw(1.37 / FOCAL);
  it('passes a consistent star field under a small turn', () => {
    const t = temporalSpeckle(render(stars, from, {seed: 1}), render(stars, to, {seed: 2}), from, to,
      render(stars, to, {seed: 3}));
    expect(t.pixels).toBeGreaterThan(W * H * .8);
    expect(passes(t), JSON.stringify(t)).toBe(true);
  });

  it('fails per-frame star rank jitter', () => {
    // Stars past rank 1500 come and go each frame, as if ranks were drawn
    // per frame instead of keyed to the world.
    const pop = (seed: number) => (star: Star) => star.rank < 1500 || hash(star.rank, 0, seed) < .5 ? 1 : 0;
    const t = temporalSpeckle(render(stars, from, {seed: 1, gain: pop(1)}), render(stars, to, {seed: 2, gain: pop(2)}),
      from, to, render(stars, to, {seed: 3, gain: pop(2)}));
    expect(passes(t), JSON.stringify(t)).toBe(false);
  });

  it('cancels the detector noise of the two exposures', () => {
    const t = temporalSpeckle(render(stars, from, {seed: 1, noise: 2.5}), render(stars, to, {seed: 2, noise: 2.5}),
      from, to, render(stars, to, {seed: 3, noise: 2.5}));
    expect(t.raw.rms).toBeGreaterThan(3);
    expect(passes(t), JSON.stringify(t)).toBe(true);
  });
});
