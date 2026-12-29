import { describe, expect, it } from 'vitest';
import { SUBSTANCES, substance } from '../../../../../src/core/physics/matter/substances/index';
import { material } from '../../../../../src/engine/simulate/matter/endless';
import { KINDS } from '../../../../../src/engine/simulate/matter/kinds';
import { AS_IT_LIES, solidOf } from '../../../../../src/engine/simulate/matter/surface/solid';
import { contactS } from '../../../../../src/makers/shared/sound/contact';
import { loudestHz, middleHz } from '../../../../../src/makers/shared/sound/wave/spectrum';
import { listed } from '../../../../../src/makers/shared/sound/events';
import { steps } from '../../../../../src/universe/time/clock';
import { db, heard, record, solid, spectrum, sure } from '../../../engine/sound/ask';

const STEEL = SUBSTANCES[substance('steel')]!.body;

const onGround = (ground: string, wet = 0) => heard('footstep', { count: 4 * 48000, stuffs: { ground }, ground: { ...AS_IT_LIES, wet } });
const speedOfShear = (s: { youngPa: number; poisson: number; densityKgM3: number }) => Math.sqrt(s.youngPa / (2 * (1 + s.poisson) * s.densityKgM3));

describe('one material for light and for sound', () => {
  it('gives every substance and every named material a body that can be struck', () => {
    for (const name of [...SUBSTANCES.map(s => s.id), ...Object.keys(KINDS)]) {
      const s = solid(name);
      expect(s.densityKgM3 > 40 && s.densityKgM3 < 20000 && s.youngPa > 1e4 && s.youngPa < 2e12 && s.poisson >= 0 && s.poisson < 0.5 && s.lossFactor > 0 && s.lossFactor < 1 && s.asperityM > 0, name).toBe(true);
    }
    for (const { id, body } of SUBSTANCES) expect(body.source.length, id).toBeGreaterThan(10);
  });
  it('lets a material nobody has named sound at once, and each differently', () => {
    const place = { kelvin: 290, rainMm: 2, gravity: 9.8, ground: [substance('basalt'), substance('sandstone'), substance('shale')], imagined: false };
    const loud = Array.from({ length: 12 }, (_, seed) => db(heard('footstep', { stuffs: { ground: sure(material(seed, place)), sole: 'horn' } })));
    expect(loud.every(Number.isFinite)).toBe(true);
    expect(new Set(loud.map(x => x.toFixed(3))).size).toBeGreaterThan(8);
  });
  it('takes what stands under a coat of paint, not the paint', () => { expect(solid('painted hull').densityKgM3).toBe(solid('iron').densityKgM3); });
  it('gives poured grains the shear speeds of loose ground, stiffer under a load as its cube root', () => {
    const light = solidOf(KINDS.gravel(), AS_IT_LIES), pressed = solidOf(KINDS.gravel(), { ...AS_IT_LIES, loadPa: 8 * AS_IT_LIES.loadPa });
    expect(speedOfShear(light)).toBeGreaterThan(150); expect(speedOfShear(light)).toBeLessThan(600);
    expect(pressed.youngPa / light.youngPa).toBeCloseTo(2, 6);
  });
  it('fills pores with water, and freezes them hard', () => {
    const dry = solid('soil'), wet = solid('soil', { ...AS_IT_LIES, wet: 1 }), frozen = solid('soil', { ...AS_IT_LIES, wet: 1, frozen: true });
    expect(wet.densityKgM3 - dry.densityKgM3).toBeGreaterThan(300);
    expect(frozen.youngPa / dry.youngPa).toBeGreaterThan(20);
    expect(solid('worn steel', { ...AS_IT_LIES, wet: 1 })).toEqual(solid('worn steel'));
  });
});

describe('what meets', () => {
  const steel = { ...STEEL, asperityM: 1e-4, looseShare: 0 }, ball = { strikerKg: 0.0041, radiusM: 0.005, speedMs: 1 };
  it('stay in contact as Hertz has it, by the numbers of both', () => {
    // source: Johnson 1985, eq. 11.24, by hand for a steel ball of 1 cm at 1 m/s on steel: 35 microseconds.
    expect(contactS({ struck: steel, striker: steel, ...ball }) * 1e6).toBeCloseTo(35, 0);
    const soft = { ...solid('grey rubber') };
    expect(contactS({ struck: steel, striker: soft, ...ball })).toBeCloseTo(contactS({ struck: soft, striker: steel, ...ball }), 12);
    expect(contactS({ struck: steel, striker: soft, ...ball })).toBeGreaterThan(10 * contactS({ struck: steel, striker: steel, ...ball }));
  });
  it('make steps loudest on gravel, softer in snow, softest on bare rock', () => {
    const [gravel, snow, rock] = ['gravel', 'snow', 'basalt'].map(g => db(onGround(g)));
    expect(gravel).toBeGreaterThan(snow! + 2); expect(snow).toBeGreaterThan(rock! + 10);
  });
  it('make wet snow quieter than dry', () => { expect(db(onGround('snow', 1))).toBeLessThan(db(onGround('snow')) - 2); });
  it('make a hard heel brighter and louder than a soft one', () => {
    const [soft, hard] = ['grey rubber', 'horn'].map(sole => heard('footstep-boards', { count: 4 * 48000, stuffs: { sole } }));
    expect(db(hard!)).toBeGreaterThan(db(soft!) + 3); expect(middleHz(spectrum(hard!))).toBeGreaterThan(1.5 * middleHz(spectrum(soft!)));
  });
  it('ring by the stuff that is struck', () => {
    const strike = (plate: string) => loudestHz(spectrum(heard({ ...record('stone-knock'), medium: 'earth-air' }, { stuffs: { plate }, events: listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed: 3 }]) })));
    expect(strike('worn steel') / strike('copper')).toBeGreaterThan(1.2);
  });
  it('sound the heel and the bed at the step the world gives, and nothing before', () => {
    const samples = heard('footstep', { count: 2 * 48000, events: listed([{ at: steps(0.5), kind: 'step', energyOverMean: 1, seed: 5 }]) });
    expect(samples.slice(0, 23000).every(x => x === 0)).toBe(true);
    expect(samples.slice(24000, 27000).some(x => Math.abs(x) > 1e-4)).toBe(true);
    expect(samples.slice(Math.ceil((0.5 + 0.75 * 0.605 + 0.2) * 48000)).every(x => x === 0)).toBe(true);
  });
});
