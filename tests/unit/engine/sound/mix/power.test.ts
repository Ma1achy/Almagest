import { describe, expect, it } from 'vitest';
import { LAWS, type LawId } from '../../../../../src/makers/shared/sound/laws';
import type { BodyShape, Numbers, SoundSolid } from '../../../../../src/makers/shared/sound/making';
import { impedance } from '../../../../../src/makers/shared/sound/wave/medium';
import { joulesPerPa2S } from '../../../../../src/makers/shared/sound/wave/power';
import { SOUND_RECORDS } from '../../../../../src/makers/shared/sound/records/catalogue';
import { listed, type SoundEvent } from '../../../../../src/makers/shared/sound/events';
import { db, medium, RATE, solid } from '../ask';

const air = medium('earth-air')!, SECONDS = 4;
function made(law: LawId, numbers: Numbers, { struck, striker, shape = 'plate' as BodyShape, events }: { struck?: SoundSolid; striker?: SoundSolid; shape?: BodyShape; events?: SoundEvent[] } = {}): Float32Array {
  const out = new Float32Array(SECONDS * RATE);
  LAWS[law].render({ out, startSample: 0n, sampleRateHz: RATE, numbers, medium: air, seed: 11, shape, struck, striker, events: events && listed(events) }, events?.[0]?.kind ?? 'strike');
  return out;
}
const sentW = (p: Float32Array) => p.reduce((sum, x) => sum + x * x, 0) / RATE * joulesPerPa2S(air) / SECONDS;
const louder = (a: Float32Array, b: Float32Array) => db(b) - db(a);

const face = (): SoundSolid => ({ ...solid('worn steel'), asperityM: 4e-4 });
const rubbed = (numbers: Numbers = {}) => made('roll', { loadN: 100, speedMs: 0.2, sizeM: 0.3, thicknessM: 0.004, soundShare: 1e-4, ...numbers }, { struck: face(), striker: face() });

describe('loudness from the cause', () => {
  it('sends the named share of the work against friction, and follows load and speed', () => {
    const heard = sentW(rubbed()), put = 0.5 * 100 * 0.2;
    expect(Math.abs(10 * Math.log10(heard / (1e-4 * put)))).toBeLessThan(3);
    expect(louder(rubbed(), rubbed({ loadN: 400 }))).toBeCloseTo(6, 0);
    expect(louder(rubbed(), rubbed({ speedMs: 0.4 }))).toBeGreaterThan(1.5);
  });
  it('gives a fire the named share of its heat', () => {
    const share = 1e-6;
    for (const [law, numbers] of [['turbulence', { peakHz: 95, speedMs: 5, gustShare: 0 }], ['crackle', { rateHz: 40, pushS: 5e-4, riseS: 1e-5 }]] as const) {
      const at = (heatKw: number) => made(law, { ...numbers, heatKw, soundShare: share });
      expect(sentW(at(80)) / (share * 80e3), law).toBeGreaterThan(0.7); expect(sentW(at(80)) / (share * 80e3), law).toBeLessThan(1.3);
      expect(louder(at(80), at(320)), law).toBeCloseTo(6, 0);
    }
  });
  it('gives rain the named share of the motion of its drops', () => {
    const at = (fallKgS: number) => made('foliage', { peakHz: 3000, speedMs: 5, gustShare: 0, fallKgS, fallMs: 6.5, soundShare: 1e-5 });
    expect(sentW(at(2e-3)) / (1e-5 * 0.5 * 2e-3 * 6.5 ** 2)).toBeCloseTo(1, 0);
    expect(louder(at(2e-3), at(8e-3))).toBeCloseTo(6, 0);
  });
  it('gives wings the weight they carry, in the gravity of the place', () => {
    const at = (liftKg: number, gravityMs2 = 9.81) => made('cycle', { pitchHz: 185, overtones: 8, rumbleShare: 0, ringsAtHz: 560, liftKg, gravityMs2 });
    expect(louder(at(1e-4), at(2e-4))).toBeCloseTo(6, 0);
    expect(louder(at(1e-4), at(1e-4, 3.7))).toBeCloseTo(20 * Math.log10(3.7 / 9.81), 0);
  });
  it('never sends more than was put in', () => {
    const blow = (at: number): SoundEvent => ({ at: BigInt(at) << 32n, kind: 'strike', energyOverMean: 1, seed: at + 1 });
    const blows = [0, 1, 2, 3].map(blow), steel = solid('worn steel');
    for (const [strikerKg, speedMs, shape] of [[4e-6, 6.5, 'plate'], [0.5, 1, 'plate'], [2, 2, 'bar'], [500, 3, 'sphere']] as const) {
      const heard = sentW(made('strike', { sizeM: 0.3, thicknessM: 0.01, strikerKg, strikerRadiusM: Math.cbrt(strikerKg / 4000), speedMs }, { struck: steel, striker: steel, shape, events: blows }));
      expect(heard, `${strikerKg} kg`).toBeLessThan(0.5 * strikerKg * speedMs ** 2);
    }
    expect(sentW(rubbed({ soundShare: 1 }))).toBeLessThan(1.3 * 0.5 * 100 * 0.2);
    expect(sentW(made('jet', { thrustN: 2e4, exhaustMs: 3000, nozzleM: 1 }))).toBeLessThan(0.5 * 2e4 * 3000);
    expect(impedance(air)).toBeGreaterThan(0);
  });
  it('types no loudness where a cause gives it', () => {
    const typed = [...SOUND_RECORDS.values()].flatMap(r => r.parts.filter(p => p.numbers.loudPa !== undefined).map(p => `${r.id}/${p.name}`));
    expect(typed.filter(name => /^(fire|footstep|stone-step|insect)|spray|creaks|file/.test(name))).toEqual([]);
    expect(typed.length).toBeLessThanOrEqual(14);
  });
});
