import { describe, expect, it } from 'vitest';
import { heatLoss, modesOf, type Body } from '../../../../../src/makers/sound/laws/modes';
import { LAWS } from '../../../../../src/makers/sound/laws';
import { listed } from '../../../../../src/makers/sound/events';
import type { SoundMedium } from '../../../../../src/makers/sound/wave/medium';
import { medium, RATE, solid } from '../ask';

const air = medium('earth-air')!, nothing: SoundMedium = { ...air, densityKgM3: 1e-9 };
const plate = (name: string, more: Partial<Body> = {}): Body => ({ solid: solid(name), shape: 'plate', sizeM: 0.15, thicknessM: 0.004, tensionNm: 0, beddingLoss: 0, ...more });
// What a body loses in itself near a pitch: decay over pi f, with no gas to send into.
const inside = (body: Body, freqHz = 1000) => heatLoss(body, nothing, freqHz) + body.solid.lossFactor;
const decays = (body: Body) => modesOf(body, nothing, 1)[0]!;

describe('what a body loses of its swing', () => {
  // source: Cremer, Heckl and Ungar, Structure-Borne Sound, typical loss factors, from memory and not read: the bounds are wide for that.
  it.each([['aluminium', 5e-5, 6e-4], ['steel', 5e-5, 6e-4], ['window glass', 6e-4, 2.5e-3], ['oak bark', 5e-3, 7e-2]])('is near the published loss of %s', (name, low, high) => {
    for (const thicknessM of [0.003, 0.006, 0.01]) {
      const lost = inside(plate(name, { thicknessM }));
      expect(lost, `${thicknessM} m`).toBeGreaterThan(low); expect(lost, `${thicknessM} m`).toBeLessThan(high);
    }
  });
  it('takes it into the decay of every swing', () => {
    const { freqHz, decayPerS } = decays(plate('aluminium'));
    expect(decayPerS).toBeCloseTo(Math.PI * freqHz * inside(plate('aluminium'), freqHz), 3);
  });
  it('tells five stuffs apart by their decay', () => {
    const each = ['aluminium', 'window glass', 'basalt', 'oak bark', 'grey rubber'].map(name => inside(plate(name)));
    each.slice(1).forEach((lost, i) => expect(lost / each[i]!, String(i)).toBeGreaterThan(1.3));
  });
  it('loses heat across a bent metal plate as Zener has it: most where the heat just gets across', () => {
    const thin = plate('aluminium', { thicknessM: 0.002 }), { densityKgM3, heat: { heldJKgK, ledWMK } } = thin.solid;
    const peakHz = Math.PI * ledWMK / (2 * thin.thicknessM ** 2 * densityKgM3 * heldJKgK);
    expect(heatLoss(thin, air, peakHz)).toBeGreaterThan(heatLoss(thin, air, 3 * peakHz));
    expect(heatLoss(thin, air, peakHz)).toBeGreaterThan(heatLoss(thin, air, peakHz / 3));
    // source: by hand, E a^2 T / (rho c) (1 + nu) / (1 - nu) / 2 for aluminium at 293 K.
    expect(heatLoss(thin, air, peakHz)).toBeCloseTo(7e10 * 2.31e-5 ** 2 * air.temperatureK / (2700 * 900) * 1.33 / 0.67 / 2, 4);
    expect(heatLoss({ ...thin, thicknessM: 0.004 }, air, 100 * peakHz) / heatLoss(thin, air, 100 * peakHz)).toBeCloseTo(0.25, 2);
    expect(heatLoss({ ...thin, warmthK: 2 * air.temperatureK }, air, peakHz) / heatLoss(thin, air, peakHz)).toBeCloseTo(2, 6);
    expect(heatLoss({ ...thin, shape: 'sphere' }, air, peakHz)).toBe(0);
  });
  it('is damped by a hand that holds it', () => {
    const free = decays(plate('window glass')), held = decays(plate('window glass', { heldNsM: 5 })), kg = 2500 * Math.PI * 0.15 ** 2 * 0.004;
    expect(held.decayPerS - free.decayPerS).toBeCloseTo(5 / (2 * kg), 6);
  });
  it('is heard: a held plate dies sooner', () => {
    const late = (heldNsM: number, bodyK = 293) => {
      const out = new Float32Array(RATE);
      LAWS.strike.render({ out, startSample: 0n, sampleRateHz: RATE, medium: air, seed: 3, shape: 'plate', struck: solid('aluminium'), numbers: { sizeM: 0.15, thicknessM: 0.004, heldNsM, bodyK }, events: listed([{ at: 0n, kind: 'strike', energyOverMean: 1, seed: 5 }]) }, 'strike');
      return out.slice(RATE / 4).reduce((sum, x) => sum + x * x, 0);
    };
    expect(late(20)).toBeLessThan(0.2 * late(0));
    expect(late(0, 900)).toBeLessThan(0.9 * late(0, 100));
  });
  it('knows a stuff with no heat numbers at once, by its inner loss alone', () => {
    const made = plate('aluminium', { solid: { ...solid('aluminium'), heat: { heldJKgK: 900, ledWMK: 237 } } });
    expect(heatLoss(made, air, 500)).toBe(0); expect(decays(made).decayPerS).toBeGreaterThan(0);
  });
});
