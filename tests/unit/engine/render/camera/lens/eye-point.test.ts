import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { CALM_EYE, humanEye, NO_WAVE_ERROR, TYPICAL_WAVE, type EyeRecord, type EyeState } from '../../../../../../src/engine/render/camera/lens/eye/record';
import { EyeSight } from '../../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { eyeColours } from '../../../../../../src/engine/render/camera/lens/eye/vision';
import { nativeDevice } from './native-device';

const DIR = process.env.EYE_POINT, ONLY = process.env.EYE_ONLY?.split(','), SCATTER = Number(process.env.EYE_SCATTER ?? 0);
const W = Number(process.env.EYE_W ?? 1440), H = Math.round(W * 0.625);

const bare = humanEye().lids.map(({ lashes: _, ...lid }) => lid);
interface Setting { readonly eye: Partial<EyeRecord> & { readonly pupilMm: number }; readonly state?: Partial<EyeState> }
const at4 = (defocus: number) => ({ ...NO_WAVE_ERROR, defocus: defocus * 2.25 });
const SETTINGS: Record<string, Setting> = {
  default: { eye: { pupilMm: 4, waveUm: NO_WAVE_ERROR } },
  typical: { eye: { pupilMm: 6, waveUm: TYPICAL_WAVE, lids: [] } },
  squint: { eye: { pupilMm: 4, waveUm: at4(0.25) }, state: { squint: 0.78 } },
  blink: { eye: { pupilMm: 5, waveUm: NO_WAVE_ERROR }, state: { shut: 0.45 } },
  myope: { eye: { pupilMm: 7, waveUm: { ...NO_WAVE_ERROR, defocus: -2.5371838 } } },
  'typical lids': { eye: { pupilMm: 6, waveUm: TYPICAL_WAVE, lids: bare } },
};

it.skipIf(!DIR)('draws a bright point seen through the eye, and the opening it came through', () => {
  mkdirSync(DIR!, { recursive: true });
  const pixelRad = 0.0004 / 16 / (W / 1024), white = eyeColours().white;
  for (const [name, { eye, state }] of Object.entries(SETTINGS)) {
    if (!(ONLY ?? Object.keys(SETTINGS).slice(0, 5)).includes(name)) continue;
    const native = nativeDevice(3), sight = new EyeSight(native.device), record = { ...humanEye(Number(process.env.EYE_SEED ?? 42)), scatter: SCATTER, ...eye }, began = Date.now();
    const [plane, out, map] = [W * H, W * H, 600 * 300].map(cells => native.device.createBuffer({ size: cells * 16, usage: 0 }));
    const look = () => native.run(encoder => sight.encode(encoder, record, { ...CALM_EYE, ...state }, { plane: { buffer: plane!, width: W, height: H, stride: W }, pixelRad, meanRgb: [0, 0, 0], adaptingCdM2: 1,
        sources: [{ xPx: W / 2, yPx: H / 2, depthM: Infinity, fluxRgb: white.map(c => c / pixelRad ** 2) as [number, number, number] }] }, out!));
    look();
    for (let frame = 0; sight.waiting > 0 && frame < 30 && !process.env.EYE_FIRST_FRAME; frame++) look();
    native.run(encoder => { sight.encodeOpening(encoder, record, [600, 300], map!); });
    // source: Airy: the highest light of an open, faultless pupil is its area over the square of the wavelength for each steradian
    const { colours } = eyeColours(), areaMm2 = Math.PI * (eye.pupilMm / 2) ** 2, ideal = colours.reduce((sum, { wavelengthNm, xyz }) => sum + (xyz[1] * areaMm2) / (wavelengthNm * 1e-6) ** 2, 0);
    writeFileSync(join(DIR!, `${name}.f32`), new Uint8Array(native.read(out!).map(v => v / ideal).buffer));
    writeFileSync(join(DIR!, `${name}-opening.f32`), new Uint8Array(native.read(map!).buffer));
    console.log(name, `${Date.now() - began} ms`, native.dispatched.length, 'passes', sight.bytes / 1e6, 'MB');
  }
}, 1800000);
