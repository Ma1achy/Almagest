import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import type { GpuBrightSource } from '../../../../../../src/engine/render/camera/picture-layout';
import { EyeSight } from '../../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { EyeFace } from '../../../../../../src/engine/render/camera/lens/eye/face.gpu';
import { CALM_EYE, humanEye, PUPILS, type EyeRecord, type EyeState } from '../../../../../../src/engine/render/camera/lens/eye/record';
import { packBridgeParams } from '../../../../../../src/engine/render/camera/picture-layout';
import { lookPackSource } from '../../../../../../src/engine/render/camera/picture-chain.gpu';
import { drawCameraWgslNative } from '../native-pass';
import { nativeDevice } from './native-device';

const DIR = process.env.EYE_SHEET;
const ONLY = process.env.EYE_ONLY?.split(',');
const W = Number(process.env.EYE_W ?? 480), H = Math.round(W * 0.625);

type Paint = (x: number, y: number) => readonly [number, number, number];
interface Shot { eye?: Partial<EyeRecord>; state?: Partial<EyeState>; fovDeg: number; adapt: number; show?: number; paint: Paint; lamps?: (tan: number) => GpuBrightSource[] }

const mixed = (a: readonly number[], b: readonly number[], t: number) => a.map((v, i) => v + (b[i]! - v) * t) as unknown as readonly [number, number, number];
const waves = (x: number, k: number) => Math.sin(x * k + 1.3 * Math.sin(x * k * 0.37)) * 0.5 + Math.sin(x * k * 2.3 + 2) * 0.27 + Math.sin(x * k * 5.1) * 0.13;
const day: Paint = (x, y) => {
  const far = 0.02 + 0.05 * waves(x + 3, 4), near = -0.07 + 0.04 * waves(x, 3);
  const tree = [-0.7, -0.24, 0.52].some((at, i) => { const dx = x - at, dy = y - (0.1 + i * 0.02), r = 0.12 + 0.02 * waves(Math.atan2(dy, dx) * 3 + i, 4); return Math.hypot(dx, dy) < r || (Math.abs(dx) < 0.012 && y > near - 0.05 && dy < 0); });
  if (tree) { const leaf = 0.75 + 0.35 * waves(x * 9 + y * 5, 9) * waves(y * 11, 7); return [420 * leaf, 640 * leaf, 210 * leaf]; }
  if (y > far) {
    const cloud = Math.max(0, waves(x * 1.2 + y, 5) * waves(y * 2.6 + 1, 5) * 1.6 + 0.1);
    return mixed(mixed([5200, 6200, 7200], [1700, 2900, 5600], Math.min(1, (y - far) * 1.5)), [9500, 9700, 9900], Math.min(1, cloud));
  }
  if (y > near) return [1500, 2050, 2350];
  const hut = Math.abs(x - 0.2) < 0.06 && y > near - 0.1, field = 0.85 + 0.25 * waves(x * 2 / (0.15 + near - y), 2.2);
  return hut ? [3800, 3300, 2600] : [1050 * field, 1350 * field, 520 * field];
};
const night: Paint = (x, y) => (y > -0.05 + 0.02 * waves(x, 9) ? [0.004, 0.005, 0.009] : [0.05, 0.04, 0.026]);
const lamp = (x: number, y: number, lux: number, colour: readonly number[]) => (tan: number): GpuBrightSource => ({
  xPx: x * W / 2 + W / 2, yPx: H / 2 - y * W / 2, depthM: 100, fluxRgb: colour.map(c => (c * lux) / (tan * tan)) as unknown as readonly [number, number, number],
});
const WARM = [1.35, 0.95, 0.45], COOL = [0.85, 1, 1.2];
const street = [
  [-0.62, 0.36, 0.7, WARM], [-0.36, 0.22, 0.35, WARM], [-0.2, 0.135, 0.17, WARM], [-0.11, 0.085, 0.08, WARM],
  [0.66, 0.38, 0.75, WARM], [0.38, 0.225, 0.35, WARM], [0.21, 0.135, 0.17, WARM], [0.115, 0.085, 0.08, WARM],
  [0.05, -0.05, 0.4, COOL], [0.115, -0.05, 0.4, COOL], [-0.3, -0.07, 0.06, [1.9, 0.35, 0.1]],
] as const;

const BARE = humanEye().lids.map(({ lashes: _, ...lid }) => lid);

const SHOTS: Record<string, Shot> = {
  'day, open': { fovDeg: 70, adapt: 3000, paint: day },
  'day, half shut': { fovDeg: 70, adapt: 3000, paint: day, state: { squint: 0.75 } },
  'day, nearly shut': { fovDeg: 70, adapt: 2000, paint: day, state: { squint: 0.93 } },
  'shut, sun on the lid': { fovDeg: 70, adapt: 1500, show: 4000, paint: day, state: { shut: 1 }, lamps: tan => [lamp(0.2, 0.75, 1e5, [1, 0.97, 0.9])(tan)] },
  'sun just outside': { fovDeg: 70, adapt: 3000, paint: day, state: { squint: 0.5 }, lamps: tan => [lamp(0.35, 0.72, 1e5, [1, 0.97, 0.9])(tan)] },
  'lamp at night, open': { fovDeg: 50, adapt: 0.05, show: 0.6, paint: night, lamps: tan => [lamp(0, 0.1, 2, WARM)(tan)] },
  'lamp at night, squint': { fovDeg: 50, adapt: 0.05, show: 0.6, paint: night, state: { squint: 0.72 }, lamps: tan => [lamp(0, 0.1, 2, WARM)(tan)] },
  'lamp close, open': { fovDeg: 9, adapt: 0.05, show: 6, paint: () => [0.004, 0.005, 0.009], lamps: tan => [lamp(0, 0, 0.5, WARM)(tan)] },
  'lamp close, squint': { fovDeg: 9, adapt: 0.05, show: 6, paint: () => [0.004, 0.005, 0.009], state: { squint: 0.72 }, lamps: tan => [lamp(0, 0, 0.5, WARM)(tan)] },
  'street, squint': { fovDeg: 60, adapt: 0.3, show: 0.8, paint: night, state: { squint: 0.72 }, lamps: tan => street.map(([x, y, lux, colour]) => lamp(x, y, lux, colour)(tan)) },
  'street of lamps': { fovDeg: 60, adapt: 0.3, show: 0.8, paint: night, lamps: tan => street.map(([x, y, lux, colour]) => lamp(x, y, lux, colour)(tan)) },
  'Moon': { fovDeg: 14, adapt: 0.5, show: 25, paint: (x, y) => {
    const tan = Math.tan(7 * Math.PI / 180), deg = Math.hypot(x - 0.05, y - 0.05) * tan * 180 / Math.PI;
    const sea = 0.72 + 0.28 * Math.sin(x * 190 + 2 * Math.sin(y * 160)) * Math.sin(y * 140 + 1);
    return deg < 0.26 ? [2650 * sea, 2500 * sea, 2200 * sea] : [0.012, 0.014, 0.02];
  } },
  'slit pupil and third lid': { fovDeg: 60, adapt: 60, show: 60, paint: (x, y) => day(x, y).map(v => v * 0.02) as unknown as readonly [number, number, number], eye: { pupil: PUPILS['vertical-slit'], pupilMm: 9, lids: [
    { ...BARE[0]!, openMm: 6.5, squintMm: 6.5 }, { ...BARE[1]!, openMm: 6.5, squintMm: 6.5 },
    { ...BARE[1]!, comesFromDeg: 180, cornersMm: [-11, 11], cornerHeightsMm: [6, 6], peakMm: 0, openMm: 7, squintMm: 0, thicknessMm: 0.4, tear: { heightMm: 0, radiusMm: 0 }, passes: [0.55, 0.52, 0.46] },
  ] }, state: { squint: 0.86 } },
  'facet eye': { fovDeg: 90, adapt: 3000, paint: day, eye: { pupil: PUPILS.round, pupilMm: 2, lids: [], facets: { apartDeg: 1.6, acceptDeg: 1.6 } } },
};

it.skipIf(!DIR)('draws the check sheet of what the eye sees', () => {
  mkdirSync(DIR!, { recursive: true });
  const native = nativeDevice(3);
  const eyeRecord = builtInInstrumentRecords().eye!;
  const record = eyeRecord;
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (ONLY && !ONLY.some(part => name.includes(part))) continue;
    const began = Date.now();
    const tan = Math.tan((shot.fovDeg * Math.PI) / 360) * 2 / W, words = new Float32Array(W * H * 4), mean = [0, 0, 0];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const colour = shot.paint((x + 0.5 - W / 2) / (W / 2), (H / 2 - y - 0.5) / (W / 2));
      words.set([...colour, 1], (y * W + x) * 4);
      colour.forEach((v, c) => { mean[c]! += v / (W * H); });
    }
    const lamps = shot.lamps?.(tan) ?? [];
    for (const { xPx, yPx, fluxRgb } of lamps) {
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => [Math.floor(xPx) + dx!, Math.floor(yPx) + dy!] as const)) {
        const share = Math.max(0, 1 - Math.abs(xPx - x)) * Math.max(0, 1 - Math.abs(yPx - y));
        if (x >= 0 && y >= 0 && x < W && y < H) fluxRgb.forEach((v, c) => { words[(y * W + x) * 4 + c]! += v * share; });
      }
    }
    const bytes = W * H * 16;
    const plane = native.device.createBuffer({ size: bytes, usage: 0 }), out = native.device.createBuffer({ size: bytes, usage: 0 });
    native.write(plane, words);
    const eye = { ...humanEye(19), ...shot.eye }, state = { ...CALM_EYE, ...shot.state };
    const seen = new EyeSight(native.device);
    const look = () => native.run(encoder => seen.encode(encoder, eye, state, { plane: { buffer: plane, width: W, height: H, stride: W }, pixelRad: tan, sources: lamps, meanRgb: mean as [number, number, number], adaptingCdM2: shot.adapt }, out));
    look();
    for (let frame = 0; seen.waiting > 0 && frame < 60; frame++) look();
    const file = name.replace(/[^a-z]+/gi, '-');
    writeFileSync(join(DIR!, `${file}.f32`), new Uint8Array(native.read(out).buffer));
    const bridge = packBridgeParams(record, {}, { width: W, height: H, stride: W, alreadySrgb: false, refGreyCdM2: shot.show ?? shot.adapt * 0.6, adaptCdM2: shot.show ?? shot.adapt });
    const screen = new Uint32Array(drawCameraWgslNative(lookPackSource, [bridge, native.read(out), new Uint32Array(1 + W * H)], [W, H], 3));
    writeFileSync(join(DIR!, `${file}.rgba`), new Uint8Array(screen.buffer, 4));
    console.log(name, W, H, `${Date.now() - began} ms`, native.dispatched.length);
    native.dispatched.length = 0;
  }
}, 900000);

const FACES: Record<string, { eye?: Partial<EyeRecord>; state?: Partial<EyeState>; pupilMm: number }> = {
  'front: calm': { pupilMm: 3.2 }, 'front: squint': { pupilMm: 2.4, state: { squint: 0.72 } }, 'front: blink half way': { pupilMm: 3.2, state: { shut: 0.5 } },
  'front: shut': { pupilMm: 3.2, state: { shut: 1 } }, 'front: another seed, pale': { pupilMm: 5, eye: { ...humanEye(77), pigment: 1.2 } },
  'front: shut, brown skin': { pupilMm: 3.2, state: { shut: 1 }, eye: { skin: { ...humanEye().skin, melanosomes: 0.22 } } },
  'front: calm, dark skin': { pupilMm: 3.2, eye: { seed: 5, pigment: 0.1, skin: { ...humanEye().skin, melanosomes: 0.4 } } },
  'front: slit, no lashes': { pupilMm: 7, eye: { pupil: PUPILS['vertical-slit'], pigment: 1, lids: humanEye().lids.map(({ lashes: _, ...lid }) => lid) } },
};
it.skipIf(!DIR || process.env.EYE_FACES === 'no')('draws the eye from the front', () => {
  mkdirSync(DIR!, { recursive: true });
  const native = nativeDevice(3), face = new EyeFace(native.device);
  for (const [name, { eye, state, pupilMm }] of Object.entries(FACES)) {
    const out = native.device.createBuffer({ size: W * H * 16, usage: 0 });
    native.run(encoder => face.encode(encoder, { ...humanEye(19), ...eye }, { ...CALM_EYE, ...state }, pupilMm, [W, H], out));
    const light = native.read(out), bytes = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) bytes[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, light[i * 4 + c]! / 26000)) ** (1 / 2.2));
    for (let i = 0; i < W * H; i++) bytes[i * 4 + 3] = 255;
    writeFileSync(join(DIR!, `${name.replace(/[^a-z]+/gi, '-')}.rgba`), bytes);
  }
}, 300000);
