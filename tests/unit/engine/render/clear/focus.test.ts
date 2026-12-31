import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl } from './native';

const index = 1.33, sunRad = 0.00465, size = 64, wideM = 3.2;
const waves = Array.from({ length: 12 }, (_, i) => {
  const wavenumberPerM = 2 * Math.PI / (3.4 * 0.55 ** i), turn = 2.4 * i;
  return { dirX: Math.cos(turn), dirY: Math.sin(turn), wavenumberPerM, amplitudeM: 0.055 / wavenumberPerM, phaseRad: 1.7 * i * i, steepness: 0 };
});

function lands(x: number, y: number, tiltX: number, tiltY: number, depthM: number): [number, number] {
  let slopeX = 0, slopeY = 0;
  for (const w of waves) {
    const k = w.wavenumberPerM, s = -w.amplitudeM * k * Math.sin(k * (w.dirX * x + w.dirY * y) + w.phaseRad);
    slopeX += s * w.dirX;
    slopeY += s * w.dirY;
  }
  const long = Math.hypot(slopeX, slopeY, 1), up = Math.sqrt(1 - tiltX * tiltX - tiltY * tiltY), cosine = (up - slopeX * tiltX - slopeY * tiltY) / long;
  const gain = (Math.sqrt(index * index - 1 + cosine * cosine) - cosine) / long, down = up + gain;
  return [x - depthM * (tiltX - slopeX * gain) / down, y - depthM * (tiltY - slopeY * gain) / down];
}

function dropped(depthM: number): Float64Array {
  const light = new Float64Array(size * size), pad = 0.3 * depthM, side = Math.round(size * (1 + 2 * pad / wideM)), each = 48, g = 0.6180339887, h = 0.7548776662;
  for (let n = 0; n < side * side * each; n++) {
    const cell = Math.floor(n / each), turn = 2 * Math.PI * (n * g % 1), far = sunRad * Math.sqrt(n * h % 1);
    const x = -pad + (cell % side + n * 0.5698402910 % 1) * wideM / size, y = -pad + (Math.floor(cell / side) + n * 0.3247179572 % 1) * wideM / size;
    const at = lands(x, y, far * Math.cos(turn), far * Math.sin(turn), depthM).map(v => Math.floor(v / wideM * size)) as [number, number];
    if (at.every(v => v >= 0 && v < size)) light[at[1] * size + at[0]]! += 1 / each;
  }
  return light;
}

const mean = (v: ArrayLike<number>) => Array.from(v).reduce((a, b) => a + b, 0) / v.length;
const spread = (v: ArrayLike<number>) => { const m = mean(v); return Math.sqrt(mean(Array.from(v, x => (x - m) ** 2))); };

it.runIf(nativeAble).each([1.5, 4.5])('gathers the sun on a bed %f m under waves as dropped rays do', depthM => {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 500 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.addWave({ harmonics: waves, subpixelSlopeVar: 0, microRippleAmp: 0, microRippleScaleM: 1, foamThreshold: 0, foamAlbedo: [1, 1, 1], meniscusHeightM: 0, seed: 5 });
  const out = probeClearWgsl(`
    let atM = (vec2f(f32(idx % ${size}u), f32(idx / ${size}u)) + 0.5) * ${wideM / size};
    probe_out[idx] = vec4f(clr_wave_caustic(0u, atM, ${depthM}, vec3f(0.0, 0.0, 1.0), ${index}, ${2 * depthM * Math.tan(sunRad)}));
  `, scene, new Float32Array(4), size * size, 1);
  const seen = Array.from({ length: size * size }, (_, i) => out[4 * i]!), true_ = dropped(depthM);
  const a = mean(seen), b = mean(true_), alike = mean(seen.map((v, i) => (v - a) * (true_[i]! - b))) / (spread(seen) * spread(true_));
  const said = JSON.stringify({ a, b, seen: spread(seen), dropped: spread(true_), alike, most: Math.max(...seen) });
  expect(Math.abs(a - b), said).toBeLessThan(0.05);
  expect(spread(seen) / spread(true_), said).toBeGreaterThan(0.5);
  expect(spread(seen) / spread(true_), said).toBeLessThan(1.3);
  expect(alike, said).toBeGreaterThan(0.6);
  expect(Math.max(...seen), said).toBeLessThan(5.2);
}, 120000);
