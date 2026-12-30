import { expect, it } from 'vitest';
import type { NebulaNear } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/gives';
import { gasGroups, pulsarWindOverRed, type GasSpectrum } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/light';
import { grainTemperatureK } from '../../../../../../../src/makers/cosmos/galaxy/physics/nebular/grains';
import { nuOfUm } from '../../../../../../../src/core/physics/light/spectrum/domain';

const at = ({ lines }: GasSpectrum, um: number) => lines.reduce((sum, [line, power]) => sum + (Math.abs(line - um) < .0004 ? power : 0), 0);
const place = { address: 'g>0/3/0/0/1>x', atPc: [0, 0, 0] as [number, number, number], radiusPc: 5, seed: 1 };
const region = (oxygenOh12: number): NebulaNear => ({
  ...place, kind: 'ionised', form: 'hii-region', ageMyr: 2, hAlphaErgPerS: 3.6e36,
  ionisingPhotonsPerS: 3e48, densityHCm3: 10, oxygenOh12, progenitorMassMsun: 40,
});

it('gives the published ratios of lines', () => {
  const [high, hydrogen, low, rim] = gasGroups(region(8.69)), alpha = at(hydrogen, .65628);
  // source: Osterbrock & Ferland (2006): case B 2.86, [O III] 2.98, [N II] 2.96
  expect(alpha / at(hydrogen, .48613)).toBeCloseTo(2.9, 1);
  expect(at(hydrogen, .43405) / at(hydrogen, .48613)).toBeCloseTo(.468, 1);
  expect(at(high, .50082) / at(high, .49603)).toBeCloseTo(2.98, 1);
  expect(at(low, .65853) / at(low, .65499)).toBeCloseTo(2.96, 1);
  // source: Madsen, Reynolds & Haffner (2006), bright regions of the Milky Way: [N II]/H-alpha near .3, [S II]/H-alpha near .1
  expect(at(low, .65853) / alpha).toBeGreaterThan(.12);
  expect(at(low, .65853) / alpha).toBeLessThan(.6);
  expect((at(rim, .67183) + at(rim, .67327)) / alpha).toBeGreaterThan(.03);
  expect((at(rim, .67183) + at(rim, .67327)) / alpha).toBeLessThan(.3);
});

it('lets the make-up of the gas set its lines', () => {
  const ratio = (oh: number) => { const [high, hydrogen, low] = gasGroups(region(oh)), beta = at(hydrogen, .48613); return [at(high, .50082) / beta, at(low, .65853) / beta] as const; };
  const poor = ratio(8.2), rich = ratio(8.89);
  expect(poor[0]).toBeGreaterThan(2 * rich[0]);
  expect(poor[1]).toBeLessThan(rich[1]);
});

it('tells a shock from starlight by its sulphur', () => {
  // source: Mathewson & Clarke (1973): remnants have [S II]/H-alpha above .4
  const shell = { speed: 100 } as NonNullable<NebulaNear['shell']>;
  const [, hydrogen, , rim] = gasGroups({ ...place, kind: 'remnant', form: 'supernova-remnant', shell, hAlphaErgPerS: 1e36, oIii5007ErgPerS: 1e36, nIi6584ErgPerS: 1e36, sIi6725ErgPerS: 8e35 });
  expect((at(rim, .67183) + at(rim, .67327)) / at(hydrogen, .65628)).toBeCloseTo(.8, 5);
  expect(at(rim, .6302)).toBeGreaterThan(0);
});

it('warms grains less the farther they stand', () => {
  const near = grainTemperatureK(1e39, 1), far = grainTemperatureK(1e39, 10);
  expect(near).toBeGreaterThan(far);
  expect(near).toBeGreaterThan(25);
  expect(near).toBeLessThan(120);
});

it('joins the parts of a pulsar wind', () => {
  expect(pulsarWindOverRed(4.87e14)).toBeCloseTo(1, 9);
  for (const nuHz of [1e13, 1e16]) expect(pulsarWindOverRed(nuHz * .999999) / pulsarWindOverRed(nuHz * 1.000001)).toBeCloseTo(1, 4);
  expect(pulsarWindOverRed(nuOfUm(1e4))).toBeGreaterThan(10);
});
