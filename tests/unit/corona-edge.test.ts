import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { radiance } from '../../src/core/planck';
import { BALL_FLOATS, BallRows } from '../../src/engine/body/frame';
import { limbDarkening } from '../../src/engine/body/scene';
import { LOOKS } from '../../src/engine/camera/graph/looks';
import { srgb } from '../../src/engine/camera/senses/sense';
import { coronaStar, discNMgyPerSr, threadAsks } from '../../src/kinds/star/corona';
import { hotGas, spotted, starPart } from '../../src/kinds/star/star';
import { starNoise } from '../../src/kinds/star/star-noise';
import { sunNow } from '../../src/kinds/star/sun';
import { EJECTION, ropeThreads } from '../../src/kinds/star/white-corona';
import { decodePng, encodePng } from '../../src/names/picture/png';
import { magnetic, ordinary, ray, sun } from './corona-ray';
import { able } from './made/native';

// source: look.wgsl own_output for neutral light at black zero, SDR, before glare and local contrast.
function level(light: number, disc: number) {
  const { stretch: [, k], contrast, shoulder } = LOOKS.gallery;
  const t = (Math.asinh(k * light * disc) / Math.asinh(k)) ** contrast;
  return 255 * srgb(.99 * t / (1 + t ** shoulder) ** (1 / shoulder));
}

// source: Baumbach brightness law as used by star_corona before the edge repair.
const brightness = (p: number) => 1e-6 * (.0532 * p ** -2.5 + 1.425 * p ** -7 + 2.565 * p ** -17);
it('integrates all three Baumbach powers from the limb to infinity', () => {
  const profile = starPart.module.match(/fn star_scattered\([\s\S]*?\n}/)![0];
  const code = `${profile}
@group(0) @binding(0) var<storage, read_write> samples: array<f32>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  samples[id.x] = star_scattered(samples[id.x]);
}`;
  // source: 2 ∫ B(p) p dp in units of disc-centre radiance times disc area, p = 1/x².
  const n = 1024, x = (i: number) => (i + .5) / n;
  const samples = Float32Array.from({ length: n }, (_, i) => 1 / x(i) ** 2);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', n, { 0: [samples] });
  const total = samples.reduce((sum, b, i) => sum + 4 * b / (n * x(i) ** 5), 0);
  expect(total / (2e-6 * (.0532 / .5 + 1.425 / 5 + 2.565 / 15))).toBeCloseTo(1, 4);
});

it('uses the projected radius in pixels, and applies the linear limb law just once', () => {
  const balls = new Float32Array(2 * BALL_FLOATS);
  BallRows.writeSome({ disc: { sin: 1 / 64, cos: Math.sqrt(1 - 1 / 4096), radius: 1, power: 4095 },
    glow: { r: 3, g: 4, b: 6, star: 1 }, albedo: { r: 0, g: .75, b: 1, land: 0 } }, balls, BallRows.rows);
  const frame = { balls, order: [sun, sun], focal: 384 };
  expect(coronaStar(frame)).toBeUndefined();
  expect(coronaStar({ ...frame, focal: 512 })).toMatchObject({ row: 1, radiusPx: 8 });
  expect(discNMgyPerSr(balls, 1)).toEqual([3, 3, 4]);
  for (const um of [.55, .0171, .002, .001]) {
    expect(limbDarkening(5772, um)).toBeCloseTo(um < .003 ? 1 :
      1 - radiance(5772 * .5 ** .25, um) / radiance(5772 * 1.25 ** .25, um), 12);
  }
});

it('keeps the loop counts and strength of resolved UV regions', () => {
  const now = sunNow(sun, 0n);
  now.pairs = [1, 2, 3].map(uid => ({
    plus: [.6, 0, .8], minus: [0, .6, .8], q: 1, age: 1, life: 2, area: .001, lat: 0, uid,
  }));
  for (const distanceR of [5, 20, 60]) {
    const asks = threadAsks(sun, now, 0, [0, 0, distanceR]);
    expect(asks.map(a => [a.per, a.storm])).toEqual([[26, 1], [26, 1], [9, 1]]);
  }
});

it('scales the ejected column with the length of one radius', () => {
  const a = ropeThreads(EJECTION, [0, 0, 20], 695.7, 8), b = ropeThreads(EJECTION, [0, 0, 20], 695.7 / 2, 8);
  expect(a.some((x, i) => i % 8 === 4 && x > 0)).toBe(true);
  expect(b.every((x, i) => x === a[i]! * (i % 8 === 4 ? .5 : 1))).toBe(true);
});

it.skipIf(!able)('keeps the seeded streamer pattern inside four radii and follows it beyond eight', () => {
  const rays = [60, 20, 5].flatMap(d => Array.from({ length: 64 }, (_, i) =>
    [1.01, 1.25, 1.5, 2, 3, 4, 8, 12, 18, 40].filter(p => p < d).flatMap(p => ray(d, p, i * Math.PI / 32))).flat());
  const light = ordinary(rays);
  const hot = hotGas(sun.temperatureK, spotted(sun.temperatureK, sun.star.day), sun.radiusM,
    { channels: [[[.55, 1]], [[.55, 1]], [[.55, 1]]], z: 0 })[0];
  const centre = radiance(sun.temperatureK, .55) / (1 - limbDarkening(sun.temperatureK, .55) / 3);
  let worst = 0;
  for (let i = 0; i < rays.length; i += 4) {
    const angle = rays[i + 1]!, azimuth = rays[i + 2]!, p = rays[i]! * Math.sin(angle);
    const x = Math.cos(azimuth) * Math.cos(angle), y = -Math.sin(angle), z = Math.sin(azimuth) * Math.cos(angle);
    const column = Math.sqrt(2 * Math.PI * p * .1) * Math.exp(-(p - 1) / .1);
    const noise = (k: number, j: number) => starNoise(k * x, k * y, k * z, sun.star.seed + 90 + j);
    const pattern = Math.exp(.75 * noise(3.1, 0) + .55 * noise(9, 1) + .3 * noise(27, 2) - .48);
    const belt = .35 + 1.3 * Math.exp(-((z / .55) ** 2));
    worst = Math.max(worst, Math.abs(light[i]! / ((brightness(p) + hot / centre * column) * pattern * belt) - 1));
  }
  expect(worst).toBeLessThan(.001);
  expect(ordinary(ray(100, 10))[0]).toBe(0);
});

function continuous(samples: Float32Array, exposures: number[]) {
  for (let i = 0; i < samples.length; i += 8) {
    const a = samples[i]!, b = samples[i + 4]!;
    expect(a).toBeGreaterThan(0);
    expect(Math.abs(b / a - 1)).toBeLessThan(.001);
    for (const exposure of exposures) expect(Math.abs(level(a, exposure) - level(b, exposure))).toBeLessThan(.5);
  }
}
const across = (p: number, distances: number[]) => distances.flatMap(d =>
  [0, .73, 1.7, 3.42].flatMap(phi => [p - .000005, p + .000005].flatMap(r => ray(d, r, phi))));

it.skipIf(!able)('has no step at the old boundaries over three distances and three exposures', () => {
  const rays = across(8, [60, 20, 10]);
  continuous(ordinary(rays), [1, 2 ** 25, 2 ** 30]);
  const dwarf = { ...sun, radiusM: .2 * sun.radiusM, temperatureK: 3200, star: { ...sun.star, gravity: 1100, day: 86400 } };
  continuous(ordinary(rays, dwarf), [1, 2 ** 25, 2 ** 30]);
  const active = { ...sun, star: { ...sun.star, gravity: 32, day: 86400 } };
  continuous(ordinary(rays, active, .001), [1e-14, 1e-11, 1e-9]);
  continuous(magnetic(across(14, [60, 30, 20]), 'white'), [1, 2 ** 25, 2 ** 31]);
  continuous(magnetic(across(2.6, [60, 20, 5]), 'hot'), [1, 2 ** 42, 2 ** 50]);
  expect(magnetic([60, .2, 0, .125], 'hot')[0]).toBe(.125);
  const horizon = [Math.PI / 2 - 1e-6, Math.PI / 2 + 1e-6].flatMap(a => [5, a, 0, 0]);
  continuous(ordinary(horizon), [1, 2 ** 24, 2 ** 30]);
  continuous(magnetic(horizon, 'white'), [1, 2 ** 24, 2 ** 30]);
});

// source: others.h corona_ray density and finite-disc Thomson kernel, integrated independently in t = p sinh(u).
function thomson(distanceR: number, p: number) {
  const start = -Math.acosh(distanceR / p), du = (20 - start) / 8192;
  let total = 0;
  for (let i = 0; i < 8192; i++) {
    const u = start + (i + .5) * du, r = p * Math.cosh(u), cosine = Math.tanh(u);
    const density = 2.99e8 / r ** 16 + 1.55e8 / r ** 6 + 3.6e6 / r ** 1.5;
    const limb = Math.sqrt(1 - 1 / r ** 2);
    const phase = (1 - limb) + .75 * limb * (1 + cosine ** 2);
    total += 6.652e-25 * 695.7e8 * density * r * du * .5 * (1 - limb) * phase;
  }
  return total;
}

it.skipIf(!able)('integrates the electron column from the eye and retains faint distant scattering', () => {
  const points = [5, 20, 60, 1e5].flatMap(d => [1.01, 1.5, 2, 4, 8, 14, 35, 10000].filter(p => p < d).map(p => ({ d, p })));
  const rays = points.flatMap(({ d, p }) => ray(d, p));
  const white = magnetic(rays, 'uniform'), dwarf = magnetic(rays, 'uniform', 139.14);
  // source: co_strands at zero foot, open line away from the sheet.
  const weight = .2 * Math.exp(-.1);
  points.forEach(({ d, p }, i) => {
    expect(white[4 * i]! / (thomson(d, p) * weight), `distance ${d}, impact ${p}`).toBeCloseTo(1, 3);
    expect(dwarf[4 * i]! / white[4 * i]!).toBeCloseTo(.2, 5);
    const reads = white[4 * i + 3]!;
    if (p >= 2.5) expect(reads).toBe(110 * 8);
    else expect(reads).toBeLessThanOrEqual(110 * 12);
  });
});

it.skipIf(!able || !process.env.CORONA_PICTURES)('draws the star at fixed exposure', async () => {
  mkdirSync('out', { recursive: true });
  const width = 512, height = 512, focal = 480;
  for (const distanceR of [60, 20, 5]) {
    const rays: number[] = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const u = x + .5 - width / 2, v = y + .5 - height / 2;
      rays.push(distanceR, Math.atan(Math.hypot(u, v) / focal), Math.atan2(v, u), 0);
    }
    const light = ordinary(rays, sun, .55, true), data = new Uint8ClampedArray(light.length);
    for (let i = 0; i < light.length; i += 4) {
      const value = level(light[i]! * Math.cos(rays[i + 1]!) ** 3, 2 ** (distanceR === 5 ? 16 : 25));
      data.set([value, value, value, 255], i);
    }
    writeFileSync(`out/after-${distanceR}.png`, await encodePng({ width, height, data }));
    expect(light.every(Number.isFinite)).toBe(true);
    const before = await decodePng(readFileSync(`out/before-${distanceR}.png`));
    let changed = 0, inner = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (light[i + 3]! <= 4) {
        inner++;
        if (data[i] !== before!.data[i]) changed++;
      }
    }
    console.log(distanceR, inner, changed);
    expect(changed).toBe(0);
  }
});
