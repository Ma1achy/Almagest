import { describe, expect, it } from 'vitest';
import { SUBSTANCES, substance } from '../../../../../src/core/physics/matter/substances/index';
import type { RingingShape, SoundSolid } from '../../../../../src/makers/shared/sound/making';
import { listed } from '../../../../../src/makers/shared/sound/events';
import { bubbleDecay, bubbleHz } from '../../../../../src/makers/shared/sound/laws/bubbles';
import { modesOf } from '../../../../../src/makers/shared/sound/laws/modes';
import { clapsOf } from '../../../../../src/makers/shared/sound/laws/thunder';
import { foldsHz, formantsHz } from '../../../../../src/makers/shared/sound/laws/voice';
import { eddyHz } from '../../../../../src/makers/shared/sound/laws/airflow';
import { jetPa } from '../../../../../src/makers/shared/sound/laws/jet';
import { impedance } from '../../../../../src/makers/shared/sound/wave/medium';
import type { SoundRecord } from '../../../../../src/makers/shared/sound/records/form';
import { loudestHz, middleHz } from '../../../../../src/makers/shared/sound/wave/spectrum';
import { db, heard, medium, solid, spectrum } from '../../../engine/sound/ask';

const STEEL = SUBSTANCES[substance('steel')]!.body;

const steel: SoundSolid = { ...STEEL, asperityM: 1e-4, looseShare: 0 }, air = medium('earth-air')!;
const modes = (shape: RingingShape, sizeM: number, thicknessM: number, of: SoundSolid = steel, where = air) => modesOf({ solid: of, shape, sizeM, thicknessM, tensionNm: 600, beddingLoss: 0 }, where, 8).map(m => m.freqHz);

describe('bodies ring as known ones do', () => {
  it('bar: 0.3 m of steel, 5 mm thick', () => { const f = modes('bar', 0.3, 0.005); expect(f[0]).toBeCloseTo(288.2, 0); expect(f[1]! / f[0]!).toBeCloseTo(2.7565, 3); expect(f[2]! / f[0]!).toBeCloseTo(5.4039, 3); });
  it('free plate: overtones 1.68 and 2.32 of the first', () => { const f = modes('plate', 0.2, 0.006); expect(f[1]! / f[0]!).toBeCloseTo(1.68, 2); expect(f[2]! / f[0]!).toBeCloseTo(2.32, 2); });
  it('ball: 2.64 shear speeds over its girth', () => { const cs = Math.sqrt(STEEL.youngPa / (2 * STEEL.densityKgM3 * (1 + STEEL.poisson))); expect(modes('sphere', 0.05, 0.05)[0]! * 2 * Math.PI * 0.05 / cs).toBeCloseTo(2.64, 6); });
  it('skin: overtones 1.593 and 2.136 of the first where nothing is carried along', () => { const f = modes('membrane', 0.25, 0.0005, steel, { ...air, densityKgM3: 1e-6 }); expect(f[1]! / f[0]!).toBeCloseTo(1.593, 2); expect(f[2]! / f[0]!).toBeCloseTo(2.136, 2); });
  // source: Lindholm and others 1965, thin steel plates in water, from memory: a half to two thirds of the pitch in air at a thickness of some hundredths of the width.
  it('steel in water rings lower by a third to two thirds', () => { const ratio = modes('plate', 0.15, 0.005, steel, medium('water')!)[0]! / modes('plate', 0.15, 0.005)[0]!; expect(ratio).toBeGreaterThan(1 / 3); expect(ratio).toBeLessThan(2 / 3); });
  it('is heard at the pitch worked out', () => {
    const bar: SoundRecord = { id: 'bar', kind: 'world', summary: '', medium: 'earth-air', heardAtM: 1, stuffs: { bar: 'steel' }, causes: {}, source: 'test', parts: [{ name: 'bar', law: 'strike', on: 'strike', shape: 'bar', struck: 'bar', striker: 'bar', numbers: { sizeM: 0.1, thicknessM: 0.01, strikerKg: 0.01, strikerRadiusM: 0.005 } }] };
    const samples = heard(bar, { events: listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed: 4 }]) }), pitches = modes('bar', 0.1, 0.01, solid('steel'));
    expect(Math.min(...pitches.map(f => Math.abs(loudestHz(spectrum(samples)) / f - 1)))).toBeLessThan(0.01);
  });
});

describe('the medium changes the maker', () => {
  it('is worked out from gas, warmth and pressure', () => {
    // source: ISO 2533 for air; CRC Handbook for helium, 0.1664 kg/m3 and 1007 m/s at 20 C.
    expect(air.densityKgM3).toBeCloseTo(1.204, 2); expect(air.soundMps).toBeCloseTo(343.2, 0);
    expect(medium('helium')!.densityKgM3).toBeCloseTo(0.1664, 3); expect(medium('helium')!.soundMps).toBeCloseTo(1007, -1);
  });
  it('nothing sounds in empty space but a ship within its hull', () => {
    expect(heard('wind-leaves', { medium: 'vacuum' }).every(x => x === 0)).toBe(true); expect(heard('rocket-air', { medium: 'vacuum' }).every(x => x === 0)).toBe(true);
    expect(db(heard('ship-hull', { medium: 'vacuum' }))).toBeGreaterThan(50);
  });
  it('helium lifts the tract by its speed of sound and leaves the folds', () => {
    const vowel = { open: 0.5, front: 0.5 };
    expect(formantsHz(0.17, medium('helium')!, vowel)[0]! / formantsHz(0.17, air, vowel)[0]!).toBeCloseTo(medium('helium')!.soundMps / air.soundMps, 9);
    expect(foldsHz(0.015, 18000)).toBeGreaterThan(100); expect(foldsHz(0.015, 18000)).toBeLessThan(180);
    expect(middleHz(spectrum(heard('animal-call', { medium: 'helium', count: 144000 })))).toBeGreaterThan(1.25 * middleHz(spectrum(heard('animal-call', { count: 144000 }))));
  });
  it('thin air carries little', () => { expect(db(heard('wind-leaves', { medium: 'thin-air' }))).toBeLessThan(db(heard('wind-leaves')) - 20); });
});

describe('drops, wind, thunder, jets', () => {
  it('bubbles: 3.285 m/s over the radius, sharper for small ones, lost as measured', () => {
    expect(bubbleHz(0.001, 101325, 998.2, 1.4)).toBeCloseTo(3285, -1); expect(bubbleHz(0.001, 101325, 998.2, 1.4) / bubbleHz(0.004, 101325, 998.2, 1.4)).toBeCloseTo(4, 9);
    // source: van den Doel 2005, fit to air in water: 0.13 / a + 0.0072 a^-1.5 each second.
    for (const a of [0.001, 0.002, 0.004]) expect(bubbleDecay(a, bubbleHz(a, 101325, 998.2, 1.4), { densityKgM3: 998.2, soundMps: 1482, viscosityPaS: 1e-3 }, air) / (0.13 / a + 0.0072 * a ** -1.5)).toBeCloseTo(1, 0);
  });
  it('wind: eddies at 0.2 U / d, leaves up by some 12 dB for twice the wind', () => {
    expect(eddyHz(10, 0.002)).toBeCloseTo(1000, 6);
    const at = (windMs: number) => heard('wind-needles', { count: 96000, causes: { windMs, gustShare: 0 } });
    expect(loudestHz(spectrum(at(10))) / eddyHz(10, 0.0012)).toBeCloseTo(1, 0); expect(db(at(10)) - db(at(5))).toBeCloseTo(24 * Math.log10(2) * 2, 0);
  });
  it('thunder: a flash gives 0.18 % of itself, first heard after its way, loudest low, and rolls longer from farther off', () => {
    const energy = 4e4, near = clapsOf({ channelM: 3200, distanceM: 1200, energyJPerM: energy }, { ...air, lossPerM: [1e-12, 1e-12, 1e-12, 1e-12, 1e-12, 1e-12, 1e-12, 1e-12] }, 3), ways = near.map(c => c.delayS * air.soundMps);
    const sent = near.reduce((sum, c, i) => sum + 4 * Math.PI * ways[i]! ** 2 * c.loudPa ** 2 * 0.25 * c.pushS / impedance(air), 0), channel = 3200 * energy;
    expect(sent / channel).toBeGreaterThan(0.0009); expect(sent / channel).toBeLessThan(0.0027);
    expect(Math.min(...near.map(c => c.delayS))).toBeCloseTo(1200 / air.soundMps, 0);
    const clap = heard('thunder', { count: 48000 * 14, start: 0n, events: listed([{ at: 0n, kind: 'burst', energyOverMean: 1, seed: 3 }]) });
    expect(clap.slice(0, 48000 * 2).every(x => x === 0)).toBe(true);
    // source: Holmes and others 1971: thunder peaks below some 200 Hz.
    expect(loudestHz(spectrum(clap))).toBeGreaterThan(15); expect(loudestHz(spectrum(clap))).toBeLessThan(200);
    const lasts = (distanceM: number, channelM: number) => { const d = clapsOf({ channelM, distanceM, energyJPerM: energy }, air, 3).map(c => c.delayS); return Math.max(...d) - Math.min(...d); };
    expect(lasts(1200, 6000)).toBeGreaterThan(2 * lasts(1200, 2000));
  });
  it('jet: half a percent of its power at a metre', () => { const p = jetPa(1e6, 3000, air); expect(4 * Math.PI * p * p / impedance(air) / (0.5 * 1e6 * 3000)).toBeCloseTo(0.005, 4); });
});
