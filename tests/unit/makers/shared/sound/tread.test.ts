import { describe, expect, it } from 'vitest';
import { listed, type SoundEvent } from '../../../../../src/makers/shared/sound/events';
import { LAWS } from '../../../../../src/makers/shared/sound/laws';
import { rattleOf, sunkIn } from '../../../../../src/makers/shared/sound/laws/tread';
import type { Numbers, SoundSolid } from '../../../../../src/makers/shared/sound/making';
import { joulesPerPa2S } from '../../../../../src/makers/shared/sound/wave/power';
import { middleHz } from '../../../../../src/makers/shared/sound/wave/spectrum';
import { AS_IT_LIES } from '../../../../../src/engine/simulate/matter/surface/solid';
import { soundFor } from '../../../../../src/ui/sound/agent.dev';
import { db, heard, medium, RATE, solid, spectrum } from '../../../engine/sound/ask';

const air = medium('earth-air')!, STEP: SoundEvent = { at: 0n, kind: 'step', energyOverMean: 1, seed: 5 };
function step(ground: string, numbers: Numbers = {}, { wet = 0, start = 0n, count = 2 * RATE, event = STEP } = {}): Float32Array {
  const out = new Float32Array(count);
  LAWS.tread.render({ out, startSample: start, sampleRateHz: RATE, medium: air, seed: 3, shape: 'ground', struck: solid(ground, { ...AS_IT_LIES, wet }), numbers: { loadN: 735, ...numbers }, events: listed([event]) }, 'step');
  return out;
}
const sentJ = (p: Float32Array) => p.reduce((sum, x) => sum + x * x, 0) / RATE * joulesPerPa2S(air);
const GROUNDS = ['gravel', 'snow', 'dune sand', 'dead leaf', 'soil', 'moss'];

describe('a step on ground that yields', () => {
  it('breaks only what yields', () => {
    for (const ground of GROUNDS) expect(db(step(ground)), ground).toBeGreaterThan(20);
    expect(step('basalt').every(x => x === 0)).toBe(true);
    expect(step('dust').every(x => x === 0), 'grains of 50 um rattle above the clock').toBe(true);
    expect(sunkIn(solid('basalt'), 735, 0.07, 0.3, 293)).toBeUndefined();
  });
  it('tells grounds apart by level or pitch', () => {
    const each = GROUNDS.map(g => { const p = step(g); return [db(p), Math.log2(middleHz(spectrum(p)))] as const; });
    each.forEach(([loud, octave], i) => each.slice(i + 1).forEach(([other, its], j) => expect(Math.abs(loud - other) / 3 + Math.abs(octave - its) / 0.3, `${GROUNDS[i]} ${GROUNDS[i + 1 + j]}`).toBeGreaterThan(1)));
  });
  it('sinks as the load over what the ground bears, no deeper than it lies', () => {
    const bed = (loadN: number, depthM = 0.3) => sunkIn(solid('gravel'), loadN, 0.07, depthM, 293)!;
    expect(bed(1470).sinkM).toBeGreaterThan(bed(735).sinkM);
    expect(bed(735, 0.01).sinkM).toBe(0.01);
    expect(bed(735).pieces).toBeCloseTo(Math.PI * 0.07 ** 2 * bed(735).sinkM / solid('gravel').bed!.pieceM ** 3, 6);
    expect(db(step('gravel', { loadN: 3000 }))).toBeGreaterThan(db(step('gravel')) + 6);
    expect(db(step('gravel', { depthM: 0.005 }))).toBeLessThan(db(step('gravel')) - 3);
    expect(db(step('gravel', {}, { event: { ...STEP, energyOverMean: 2 } }))).toBeGreaterThan(db(step('gravel')) + 2);
  });
  it('is crisper and louder in cold snow, and dull in wet', () => {
    const cold = step('snow', { bodyK: 253 }), mild = step('snow', { bodyK: 273 });
    expect(middleHz(spectrum(cold))).toBeGreaterThan(1.1 * middleHz(spectrum(mild)));
    expect(db(step('snow', {}, { wet: 1 }))).toBeLessThan(db(step('snow')) - 2);
    // source: three times the dry loss when the pores are full, the PRIOR of engine/simulate/matter/surface/solid.ts.
    expect(solid('gravel', { ...AS_IT_LIES, wet: 1 }).lossFactor / solid('gravel').lossFactor).toBeCloseTo(3, 6);
  });
  it('stands in the gravity of the place', () => {
    const at = (gravityMs2?: number) => heard('footstep', { count: 2 * RATE, gravityMs2 });
    expect(at(9.81)).toEqual(at());
    expect(db(at(1.62))).toBeLessThan(db(at()) - 6);
    expect(soundFor(['hear', 'footstep'], { seconds: '1', pull: '1.62' }, 0n)).not.toEqual(soundFor(['hear', 'footstep'], { seconds: '1' }, 0n));
    expect(db(heard('insect-buzz', { gravityMs2: 3.7 })) - db(heard('insect-buzz'))).toBeCloseTo(20 * Math.log10(3.7 / 9.81), 0);
  });
  it('gives a foot on dust its own thud, though the grains rattle above hearing', () => {
    const thud = heard('footstep', { count: 2 * RATE, stuffs: { ground: 'dust' } });
    expect(db(thud)).toBeGreaterThan(15); expect(middleHz(spectrum(thud))).toBeLessThan(200);
  });
  it('rattles only under the share of the foot that stands on a bed', () => {
    const whole = solid('gravel'), half = { ...whole, bed: { ...whole.bed!, rattleShare: whole.bed!.rattleShare / 2 } }, stripped = { ...whole, bed: null };
    const by = (struck: SoundSolid) => { const out = new Float32Array(2 * RATE); LAWS.tread.render({ out, startSample: 0n, sampleRateHz: RATE, medium: air, seed: 3, shape: 'ground', struck, numbers: {}, events: listed([STEP]) }, 'step'); return db(out); };
    expect(by(half) - by(whole)).toBeCloseTo(-3, 1);
    expect(by(stripped)).toBe(-Infinity);
  });
  it('does not sink into a road, whose stones are bound', () => {
    expect(solid('asphalt')).toMatchObject({ bed: null, looseShare: 0 });
    expect(solid('asphalt').densityKgM3).toBeGreaterThan(1800);
    expect(solid('gravel').looseShare).toBe(1);
  });
  it('mixes heat and beds by their shares', () => {
    expect(solid('aluminium').heat).toEqual({ heldJKgK: 900, ledWMK: 237, expansionPerK: 23.1e-6 });
    const { bed, looseShare } = solid('limestone');
    expect(looseShare).toBeCloseTo(0.02, 6); expect(bed!.rattleShare).toBeCloseTo(0.02 * 0.01, 8);
  });
  it('sends of a grain\'s swing what a small ball swinging to and fro does', () => {
    const grit = solid('gravel'), { freqHz, sentShare } = rattleOf(grit, 0.03, 24e3, 1, air.densityKgM3, air.soundMps), ka = Math.PI * freqHz * 0.03 / air.soundMps;
    const sent = air.densityKgM3 * air.soundMps * Math.PI * 0.015 ** 2 * ka ** 4 / 3 / (grit.densityKgM3 * Math.PI / 6 * 0.03 ** 3), lost = 2 * Math.PI * freqHz * grit.lossFactor;
    expect(ka).toBeLessThan(0.3); expect(sentShare / (sent / (sent + lost))).toBeCloseTo(1, 2);
  });
  it('sends less than the work of the foot', () => {
    for (const ground of GROUNDS) {
      const bed = sunkIn(solid(ground), 735, 0.07, 0.3, 293)!, workJ = (1.2 + 1.1) * 735 * bed.sinkM / 2;
      expect(sentJ(step(ground)), ground).toBeLessThan(0.01 * workJ);
      expect(sentJ(step(ground)), ground).toBeGreaterThan(0);
    }
  });
  it('is the same in blocks as whole, and the same asked again', () => {
    const whole = step('gravel'), parts = new Float32Array(whole.length);
    for (let at = 0; at < whole.length; at += 4096) parts.set(step('gravel', {}, { start: BigInt(at), count: Math.min(4096, whole.length - at) }), at);
    expect(parts).toEqual(whole);
    expect(step('gravel')).toEqual(whole);
  });
});
