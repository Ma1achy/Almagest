import { expect, it } from 'vitest';
import { linearToSrgbScalar } from '../../../../../src/core/physics/light/srgb.twin';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { neutral } from '../../../../../src/engine/render/picture/camera';
import { Radiance, pixelSr } from '../../../../../src/engine/render/picture/target';
import { lightLeft, missedLight } from '../../../../../src/engine/render/picture/missed-light';
import { HISTORY_PIXEL_BYTES, packLightScene, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { oneCodeWm2Sr, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { computeBinLayout, TAIL_WORDS } from '../../../../../src/engine/render/picture/work-bounds';
import radiance from '../../../../../src/engine/render/picture/radiance.wgsl?raw';
import visibility from '../../../../../src/engine/render/picture/visibility.wgsl?raw';
import unsound from '../../../../../src/engine/render/shaders/unsound.wgsl?raw';
import { able, drawNative, runNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { skyRays } from './sky-rays';
import { drawSplit } from './split';

// source: Mars day reading, 640 by 400 at eight looks
const referenceWm2Sr = 2.9536523818969727;
const steps = (ray: Float32Array) => new Uint32Array(ray.buffer).reduce((sum, word, i) =>
  sum + (i % 12 === 9 && !(word & 0x40000000) ? (word & 65535) >>> 4 : 0), 0);

it.runIf(able)('keeps a bright band or a bright background and crosses the allowance smoothly', () => {
  const answer = runNative(`${unsound}\n${radiance}\n${visibility}
    @group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
    @compute @workgroup_size(1) fn judge(@builtin(global_invocation_id) id: vec3u) {
      let peak = vec3f(0.0, f32(id.x) * 0.125, 0.0);
      let light = vec3f(1000.0);
      let one = vec3f(1.0);
      let none = vec3f(0.0);
      out[id.x] = vec4f(pic_remaining(light, one, peak, none, 10.0).x,
        pic_remaining(light, one, peak, none, 0.25).x,
        pic_remaining(light, one, peak, one, 10.0).x,
        pic_remaining(light, one, -one, none, 10.0).x);
    }`, [new Float32Array(36)], 9);
  expect([...answer.filter((_, i) => i % 4 === 0)]).toEqual([0, 0, 0, 0, 0, .15625, .5, .84375, 1]);
  expect(answer[9]).toBe(1);
  expect(answer[2]).toBe(1);
  expect(answer[3]).toBe(1);
});

it('gives no allowance before the meter reads and halves it for twice the exposure', () => {
  const channels = valueOf(channelsOf(visibleBands));
  expect(oneCodeWm2Sr(0, 1, channels)).toBe(0);
  const one = oneCodeWm2Sr(1, 1, channels);
  expect(one).toBeGreaterThan(0);
  expect(oneCodeWm2Sr(1, 2, channels)).toBe(one / 2);
});

let sky: ReturnType<typeof skyRays>;
it.runIf(able).each([
  { sunDeg: 60 }, { sunDeg: 25, thin: true }, { sunDeg: 6 }, { sunDeg: 3 }, { sunDeg: 0 },
  { sunDeg: -3 }, { sunDeg: -6 }, { sunDeg: -30 }, {}, { water: true }, { water: true, second: true },
  { sunDeg: 25, thin: true, nebula: true }, { sunDeg: 60, star: true },
])('keeps the difference below one display code for %j', async input => {
  const { scene, view, ...frame } = await (sky ??= skyRays())(input);
  const code = oneCodeWm2Sr(referenceWm2Sr, 1, scene.channels);
  const full = drawSplit(scene, view, frame);
  const quick = drawSplit(scene, view, { ...frame, oneCodeWm2Sr: code });
  const displayed = (rays: Float32Array) => {
    const target = new Radiance(scene.view, scene.bands);
    target.radianceWm2Sr.set(rays.filter((_, i) => i % 12 < 3));
    return valueOf(neutral.film({ scene: target, exposure: { gain: 1, referenceWm2Sr } })).map(linearToSrgbScalar);
  };
  const whole = displayed(full), shown = displayed(quick);
  expect(Math.max(...shown.map((value, i) => 255 * Math.abs(value - whole[i]!)))).toBeLessThan(1);
  const before = steps(full), after = steps(quick);
  expect(before).toBeGreaterThan(0);
  if (input.second) {
    const single = await sky!({ water: true });
    expect(before).toBe(2 * steps(drawSplit(single.scene, single.view, single)));
  }
  expect(after).toBeLessThanOrEqual(before);
  for (let i = 0; i < full.length; i++) if (i % 12 < 3) {
    expect(Math.abs(quick[i]! - full[i]!)).toBeLessThan(code);
  }
  if (input.nebula || (input.sunDeg ?? 0) <= -6 || input.sunDeg === undefined && !input.water) {
    expect(after).toBe(before);
    if (input.nebula) expect(quick[0]).toBeGreaterThan(10);
  } else if (input.sunDeg === -3) {
    expect(after).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  } else {
    expect(after).toBe(0);
  }
  if (input.star) {
    const points = new Uint32Array(quick.buffer).filter((word, i) => i % 12 === 9 && !!(word & 0x40000000));
    expect(points).toHaveLength(1);
    expect(points[0]).toBeGreaterThan(0x40000000);
  }
  const packed = valueOf(packLightScene(scene, view, 512 << 20, 64));
  const { width, height } = packed, uniform = resolveUniformWords(width, height, 1, false, 0, height, 0, packed, 3);
  const history = new Float32Array(width * height * HISTORY_PIXEL_BYTES / 4);
  const totals = drawNative(resolveCode(), [uniform, quick, packed.surfaceHits, history, new Float32Array(quick.length),
    new Uint32Array(3 + TAIL_WORDS), packed.tileData], [width, height], 1, 5);
  const left = missedLight(new Uint32Array(totals.buffer).subarray(3));
  expect(left.lightBoundedRays > 0).toBe(after < before);
  expect(left.lightLeftAtMostWm2 > 0).toBe(after < before);
  let missingWm2 = 0;
  for (let i = 0; i < width * height; i++) {
    const sr = pixelSr(scene.view, i % width, Math.floor(i / width));
    for (let c = 0; c < 3; c++) missingWm2 += sr * Math.abs(full[12 * i + c]! - quick[12 * i + c]!);
  }
  expect(lightLeft(left).atMostWm2).toBeGreaterThanOrEqual(missingWm2);
}, 60000);

it('includes the energy counters in the device storage limit', () => {
  const layout = (bytes: number) => computeBinLayout(128, 128, 16, 1, 1, bytes);
  const bytes = 4 * (valueOf(layout(512 << 20)).metaWords + TAIL_WORDS);
  expect(layout(bytes).ok).toBe(true);
  expect(layout(bytes - 4).ok).toBe(false);
});

it.runIf(able)('keeps the disc of a lamp and the reflected light of a body beyond the air', async () => {
  const { scene, view, ...frame } = await (sky ??= skyRays())({ sunDeg: 60 });
  scene.add({ kind: 'surface', address: 'disc',
    shape: { type: 'hit', distanceM: 1e11, bounds: { left: 0, top: 0, right: 1, bottom: 1 } },
    emittedWm2Sr: [1e6, 1e6, 1e6], reflectedWm2Sr: [0, 0, 0], transmission: [0, 0, 0] });
  scene.add({ kind: 'surface', address: 'moon',
    shape: { type: 'hit', distanceM: 4e8, bounds: { left: 1, top: 0, right: 2, bottom: 1 } },
    emittedWm2Sr: [0, 0, 0], reflectedWm2Sr: [20, 20, 20], transmission: [0, 0, 0] });
  const full = drawSplit(scene, view, frame);
  const quick = drawSplit(scene, view, { ...frame, oneCodeWm2Sr: oneCodeWm2Sr(referenceWm2Sr, 1, scene.channels) });
  expect(quick[0]).toBeGreaterThan(1e5);
  expect(quick[12]).toBeGreaterThan(15);
  expect(steps(quick)).toBeLessThan(steps(full));
  for (const i of [0, 1, 2, 12, 13, 14]) expect(quick[i]).toBe(full[i]);
}, 60000);
