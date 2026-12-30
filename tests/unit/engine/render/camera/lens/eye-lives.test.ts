import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { builtInInstrumentRecords } from '../../../../../../src/engine/render/camera/capture/presets';
import { eyeLives, openShare, stateOf, type EyeLife, type LightAtEye } from '../../../../../../src/engine/render/camera/lens/eye/alive';
import { ratingOf } from '../../../../../../src/engine/render/camera/lens/eye/discomfort';
import { humanEye } from '../../../../../../src/engine/render/camera/lens/eye/record';
import { EyeSenses } from '../../../../../../src/engine/render/camera/lens/eye/senses.gpu';
import { EyeSight } from '../../../../../../src/engine/render/camera/lens/eye/sight.gpu';
import { eyeColourSense } from '../../../../../../src/engine/render/camera/picture-layout';
import { nativeDevice } from './native-device';

const EYE = humanEye(), RODS = eyeColourSense(builtInInstrumentRecords().eye!).rodShare;
type Course = (momentS: number) => { readonly field: number; readonly lamp?: { readonly lux: number; readonly deg: number } };
const lightOf = ({ field, lamp }: ReturnType<Course>): LightAtEye => ({ fieldCdM2: field, usualCdM2: field, rodShare: RODS, lamps: lamp ? [{ lux: lamp.lux, fromGazeDeg: lamp.deg }] : [] });

function lived(course: Course, seconds: number, speed = 1, step = 1 / 60): readonly EyeLife[] {
  const lives: EyeLife[] = [];
  let life: EyeLife | undefined;
  for (let k = 0; k * step <= seconds + 1e-9; k++) lives.push(life = eyeLives(EYE, life, lightOf(course(k * step)), k * step, speed));
  return lives;
}
const at = (lives: readonly EyeLife[], seconds: number) => lives[Math.round(seconds * 60)]!;

const ONTO_SNOW: Course = t => ({ field: t < 1 ? 0.01 : 12000 });
const SUN_FROM_BEHIND: Course = t => ({ field: 0.02, lamp: { lux: t < 1 ? 0 : 1.2e5 * Math.min(1, (t - 1) / 8), deg: 8 } });
const LAMP_PASSING: Course = t => ({ field: 0.05, lamp: { lux: 5, deg: t < 2 ? 60 : t < 4 ? 20 : t < 6 ? 5 : t < 8 ? 20 : 60 } });

describe('an eye that lives in the light it gets', () => {
  it('rates glare as the published law does', () => {
    // source: Schmidt-Clausen & Bindels: W = 5 where E = .003 (1 + sqrt(L / .04)) angle^.46
    expect(ratingOf([{ lux: 0.003 * 2 * 60 ** 0.46, fromGazeDeg: 1 }], 0.04)).toBeCloseTo(5, 9);
    expect(ratingOf([{ lux: 1, fromGazeDeg: 5 }], 0.1)).toBeLessThan(ratingOf([{ lux: 1, fromGazeDeg: 60 }], 0.1));
  });

  it('goes from a dark room onto snow in sunlight: blinks, narrows its pupil and lids, then eases', () => {
    const lives = lived(ONTO_SNOW, 90);
    expect(at(lives, 0.9).pupilMm).toBeGreaterThan(6);
    expect(at(lives, 1.05).shut).toBeLessThan(0.05);
    expect(Math.max(...lives.slice(60, 80).map(life => life.shut))).toBeGreaterThan(0.9);
    expect(at(lives, 1.2).pupilMm).toBeGreaterThan(at(lives, 0.9).pupilMm - 0.3);
    expect(at(lives, 3).pupilMm).toBeLessThan(3);
    expect(at(lives, 2).squint).toBeGreaterThan(0.5);
    expect(at(lives, 90).squint).toBeLessThan(at(lives, 2).squint * 0.6);
    expect(at(lives, 2).coneCdM2).toBeGreaterThan(1000);
  });

  it('takes minutes to half an hour to see in the dark again, and less with a quicker speed', () => {
    const outside = lived(() => ({ field: 12000 }), 1).at(-1)!, minutes = (speed: number) => {
      let life = outside;
      return Array.from({ length: 40 }, (_, k) => { for (let i = 1; i <= 60; i++) life = eyeLives(EYE, life, lightOf({ field: 1e-3 }), 1 + k * 60 + i, speed); return life; });
    };
    const slow = minutes(1), quick = minutes(20);
    expect(slow[4]!.coneGone).toBeLessThan(0.1 * outside.coneGone);
    expect(slow[4]!.rodGone).toBeGreaterThan(0.2);
    expect(slow[14]!.rodGone).toBeGreaterThan(1e-3);
    expect(slow[34]!.rodGone).toBeLessThan(5e-4);
    expect(quick[1]!.rodGone).toBeLessThan(5e-4);
    expect(slow[0]!.pupilMm).toBeGreaterThan(6);
  });

  it('squints more the nearer a lamp passes and opens wider again than it closed quickly', () => {
    const lives = lived(LAMP_PASSING, 10);
    expect(at(lives, 1.9).squint).toBeLessThan(at(lives, 3.9).squint);
    expect(at(lives, 3.9).squint).toBeLessThan(at(lives, 5.9).squint);
    expect(at(lives, 9.9).squint).toBeLessThan(at(lives, 5.9).squint);
    expect(at(lives, 4.3).squint - at(lives, 3.9).squint).toBeGreaterThan(at(lives, 5.9).squint - at(lives, 6.3).squint);
  });

  it('closes on the Sun as it comes from behind a planet, and gives the same life for the same light', () => {
    const lives = lived(SUN_FROM_BEHIND, 12);
    expect(at(lives, 0.5).squint).toBe(0);
    expect(at(lives, 5).squint).toBeGreaterThan(0.6);
    expect(at(lives, 12).pupilMm).toBeLessThan(at(lives, 0.5).pupilMm - 2);
    expect(lived(SUN_FROM_BEHIND, 12).at(-1)).toEqual(lives.at(-1));
    expect(openShare(EYE, stateOf(EYE, at(lives, 0.5)), 4)).toBeCloseTo(1, 6);
  });
});

const DIR = process.env.EYE_LIVES, W = Number(process.env.EYE_W ?? 320), H = Math.round(W * 0.625);
const wave = (x: number, k: number) => Math.sin(x * k + 1.3 * Math.sin(x * k * 0.37)) * 0.6 + Math.sin(x * k * 2.3 + 2) * 0.4;
type Paint = (x: number, y: number, momentS: number) => readonly [number, number, number];
const room: Paint = (x, y) => { const lit = Math.abs(x - 0.3) < 0.14 && Math.abs(y - 0.08) < 0.2 ? 4 : 1 - 0.4 * Math.abs(x), door = 0.008 * lit; return [door * 1.2, door, door * 0.7]; };
const snow: Paint = (x, y) => {
  const ridge = 0.04 + 0.07 * wave(x + 1, 5), tree = [-0.6, 0.5].some(at => Math.abs(x - at) < 0.05 * (1 - (y + 0.1) / 0.4) && y > -0.1 && y < 0.3);
  if (tree) return [500, 700, 420];
  if (y > ridge) return [2600, 4200, 7600];
  const lit = 0.82 + 0.18 * wave(x * 2 + y * 4, 6);
  return [14500 * lit, 14200 * lit, 14000 * lit];
};
const limb: Paint = (x, y) => { const r = Math.hypot(x + 0.9, y); return r < 0.75 ? [0.004, 0.006, 0.01] : r < 0.76 ? [0.15, 0.3, 0.7] : (Math.sin(x * 9137 + y * 7919) * 43758.5) % 1 > 0.997 ? [0.6, 0.6, 0.6] : [2e-4, 2e-4, 3e-4]; };
const road: Paint = (_, y) => (y < -0.05 ? [0.06, 0.05, 0.035] : [0.004, 0.005, 0.008]);
interface Strip { readonly course: Course; readonly paint: Paint; readonly times: readonly number[]; readonly halfDeg: number; readonly warm: readonly number[] }
const STRIPS: Record<string, Strip> = {
  'onto snow': { course: ONTO_SNOW, paint: (x, y, t) => (t < 1 ? room : snow)(x, y, t), times: [0.9, 1.02, 1.1, 1.3, 2, 4, 15, 60], halfDeg: 35, warm: [1, 1, 1] },
  'out of the sun': { course: t => ({ field: t < 1 ? 12000 : 0.01 }), paint: (x, y, t) => (t < 1 ? snow : room)(x, y, t), times: [0.9, 1.1, 2, 5, 30, 120, 600, 1500], halfDeg: 35, warm: [1, 1, 1] },
  'sun from behind a planet': { course: SUN_FROM_BEHIND, paint: limb, times: [0.9, 1.2, 1.6, 2.5, 4, 6, 9, 12], halfDeg: 20, warm: [1, 0.98, 0.93] },
  'lamp passing': { course: LAMP_PASSING, paint: road, times: [1.9, 2.4, 3.9, 4.2, 4.6, 5.9, 6.4, 7.9], halfDeg: 35, warm: [1.35, 0.95, 0.45] },
  'after-image': { course: t => (t < 4 ? { field: 1, lamp: { lux: 3000, deg: 0.17 } } : { field: 60 }), paint: (_, __, t) => (t < 4 ? [1, 1, 1] : [60, 60, 60]), times: [1, 3.9, 4.3, 5, 8, 20, 60, 180], halfDeg: 20, warm: [1.35, 0.95, 0.45] },
};

it.skipIf(!DIR)('draws the check sheets of an eye along its time', () => {
  mkdirSync(DIR!, { recursive: true });
  const sense = eyeColourSense(builtInInstrumentRecords().eye!);
  for (const [name, { course, paint, times, halfDeg, warm }] of Object.entries(STRIPS)) {
    if (process.env.EYE_ONLY && !process.env.EYE_ONLY.split(',').includes(name)) continue;
    const native = nativeDevice(3), sight = new EyeSight(native.device), senses = new EyeSenses(native.device), bytes = W * H * 16;
    const [plane, seen, shown] = [0, 1, 2].map(() => native.device.createBuffer({ size: bytes, usage: 0 })), pixelRad = (Math.tan((halfDeg * Math.PI) / 180) * 2) / W, rows: unknown[] = [];
    let life: EyeLife | undefined, now = 0, drawnS = -1;
    times.forEach((time, k) => {
      const dark = time - now > 5;
      while (now < time - 1e-9) {
        const next = Math.min(time, now + (time - now > 5 ? 1 : 1 / 60));
        life = eyeLives(EYE, life ?? eyeLives(EYE, undefined, lightOf(course(0)), 0, 1), lightOf(course(next)), next, 1);
        now = next;
        if (time - now < (name === 'onto snow' || name === 'lamp passing' ? 0.04 : 1e-9) || (dark && now % 60 < 1) || (name === 'after-image' && now - drawnS > (now < 8 ? 0.499 : 9.99))) draw(k, time - now < 1e-9);
      }
    });
    function draw(k: number, keep: boolean): void {
      drawnS = now;
      const { lamp } = course(now), words = new Float32Array(W * H * 4), mean = [0, 0, 0] as [number, number, number];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const colour = paint((x + 0.5 - W / 2) / (W / 2), (H / 2 - y - 0.5) / (W / 2), now); words.set([...colour, 1], (y * W + x) * 4); colour.forEach((v, c) => { mean[c]! += v / (W * H); }); }
      native.write(plane!, words);
      const away = lamp ? Math.tan((lamp.deg * Math.PI) / 180) / pixelRad : 0;
      native.run(encoder => {
        sight.encode(encoder, { ...EYE, pupilMm: life!.pupilMm }, stateOf(EYE, life!), { plane: { buffer: plane!, width: W, height: H, stride: W }, pixelRad, meanRgb: mean, adaptingCdM2: life!.coneCdM2,
          sources: lamp && lamp.lux > 0 ? [{ xPx: W / 2 + away, yPx: H / 2 - (name === 'lamp passing' ? H * 0.12 : 0), depthM: 100, fluxRgb: warm.map(c => (c * lamp.lux) / pixelRad ** 2) as [number, number, number] }] : [] }, seen!);
        senses.encode(encoder, { buffer: seen!, width: W, height: H, stride: W }, life!, sense, 1, shown!);
      });
      if (!keep) return;
      const light = native.read(shown!), rgb = new Uint8Array(W * H * 3);
      for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(255 * light[i * 4 + c]!);
      writeFileSync(join(DIR!, `${name.replaceAll(' ', '-')}-${k}.rgb`), rgb);
      const { past: _, ...plain } = life!;
      rows.push({ time: now, ...plain, seenSquint: stateOf(EYE, life!).squint });
    }
    writeFileSync(join(DIR!, `${name.replaceAll(' ', '-')}.json`), JSON.stringify({ W, H, rows }));
    console.log(name, native.dispatched.length);
  }
}, 2400000);
