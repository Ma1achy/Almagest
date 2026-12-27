import { describe, expect, it } from 'vitest';
import { groundSent } from '../../../../src/makers/land/cloud-ground/index';
import { CONE_PARTS, CONE_XYZ, EYE_BANDS, EYE_WAVELENGTHS_UM, NATIVE_CURVES, coneSamples } from '../../../../src/makers/galaxy/physics/cones';
import { radiance } from '../../../../src/core/light/planck';
import { reflectance } from '../../../../src/kinds/planet/land/page/spectra';
import { channelBands } from '../../../../src/makers/galaxy/spectrum/spectra';
import before from '../../../fixtures/channels/other-ways.json';
import { lookIds, lookState, otherStates } from './graph/channel-states';

type List = readonly (readonly [number, number])[];
const sum = (l: List, f: (um: number) => number) => l.reduce((s, [u, w]) => s + w * f(u), 0), sun = (um: number) => radiance(5772, um, 0);
const rgb = (cones: number[]) => {
  const [x, y, z] = CONE_XYZ.map(r => r.reduce((s, v, i) => s + v * cones[i]!, 0)) as [number, number, number];
  return [3.2406 * x - 1.5372 * y - .4986 * z, -.9689 * x + 1.8758 * y + .0415 * z, .0557 * x - .204 * y + 1.057 * z];
};
/** The cones as they are, a thousandth of a micrometre at a time. */
const whole = EYE_BANDS.map(id => { const { um, t, lnNorm } = NATIVE_CURVES[id]!; return um.slice(1).map((u, k): [number, number] => [.5 * (u + um[k]!), .5 * (t[k]! + t[k + 1]!) * Math.log(u / um[k]!) / lnNorm]); });
const one = EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]);

const ground = (kelvin: number, rain: number) => (um: number) => groundSent(200, kelvin, rain, 0, 0, [um])[0]!;
const SURFACES: Record<string, (um: number) => number> = {
  grass: ground(292, 1.1), forest: ground(298, 2.5), desert: ground(298, .05), 'dry grass': ground(296, .6), snow: ground(255, 1),
  leaves: um => reflectance('leaves', um), sandstone: um => reflectance('sandstone', um),
  sea: um => um < .5 ? .05 - .28 * (um - .4) : um < .6 ? .022 - .195 * (um - .5) : .0025,
};
/** What a surface sends back under the Sun, 1 for a white one. As the engine has it: the mean of the surface times the mean of the light, each over the channel. */
const drawn = (l: readonly List[], f: (um: number) => number) => { const w = rgb(l.map(c => sum(c, sun))); return rgb(l.map(c => sum(c, f) * sum(c, sun))).map((v, k) => v / w[k]!); };
const truth = (f: (um: number) => number) => { const w = rgb(whole.map(c => sum(c, sun))); return rgb(whole.map(c => sum(c, u => f(u) * sun(u)))).map((v, k) => v / w[k]!); };
const bright = (c: number[]) => .2126 * c[0]! + .7152 * c[1]! + .0722 * c[2]!;

describe('channels of the picture', () => {
  it('leaves films, instruments, single bands and bands no eye sees bit for bit', () => {
    const now = otherStates();
    expect(Object.keys(now)).toEqual(Object.keys(before));
    for (const [name, obs] of Object.entries(now)) expect(JSON.stringify(channelBands(obs)), name).toBe(JSON.stringify((before as Record<string, unknown>)[name]));
  });
  it('spreads each cone of every look, and keeps the sum of flat light', () => {
    for (const look of lookIds) for (const z of [0, .02]) channelBands(lookState(look, z)).forEach((l, c) => {
      expect(l).toHaveLength(CONE_PARTS);
      expect(sum(l, () => 1)).toBeCloseTo(1, 12);
      expect(sum(l, um => um)).toBeCloseTo(EYE_WAVELENGTHS_UM[c]!, 6);
      expect(l.every(([, w]) => w > 0)).toBe(true);
    });
    expect(coneSamples(1, 1)[0]![0]).toBeCloseTo(EYE_WAVELENGTHS_UM[1], 6);
  });
  it('gives known surfaces their colour under the Sun', () => {
    const now = channelBands(lookState('eye')), off: { was: number; is: number }[] = [];
    for (const [name, f] of Object.entries(SURFACES)) {
      const t = truth(f), a = drawn(one, f), b = drawn(now, f), far = (c: number[]) => Math.max(...c.map((v, k) => Math.abs(v - t[k]!))) / bright(t);
      if (process.env.SHOW) console.log('SURFACE', name.padEnd(10), ...[t, a, b].map(c => c.map(v => v.toFixed(4)).join(' ') + ' |'), far(a).toFixed(3), far(b).toFixed(3), 'brightness', (bright(a) / bright(t)).toFixed(3), (bright(b) / bright(t)).toFixed(3));
      off.push({ was: far(a), is: far(b) });
      expect(far(b), name).toBeLessThan(.09);
      // What is left comes from taking the mean of the surface and the mean of the light apart. It is largest for deep sea, whose colour is steepest where the Sun's light is too.
      expect(Math.abs(bright(b) / bright(t) - 1), name).toBeLessThan(name === 'sea' ? .06 : .03);
    }
    const mean = (k: 'was' | 'is') => off.reduce((s, x) => s + x[k], 0) / off.length;
    expect(mean('is')).toBeLessThan(.4 * mean('was'));
  });
});
