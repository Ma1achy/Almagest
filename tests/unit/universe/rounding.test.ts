import { expect, it } from 'vitest';
import { window2 } from '../../../src/universe/address/field';
import { FIELD_BINS } from '../../../src/universe/address/field-survey';
import { wolfRayetMinMassSuns } from '../../../src/universe/ages/stellar-track';
import { turnsAhead } from '../../../src/universe/births/rails';
import { direction } from '../../../src/universe/catalogue/members';
import { coldGas } from '../../../src/universe/census/gas';
import { KNOTS } from '../../../src/universe/interface';
import { firstLight } from '../../../src/universe/sky/index';
import { acos, ten } from '../../../src/universe/systems/chance';
import { lightAt } from '../../../src/universe/time/light';
import { nmgyOfMagnitude } from '../../../src/universe/units';
import { vtLevel } from '../../../src/universe/web/lattice';

it('keeps the last bit of the redshift knots and magnitude scale', () => {
  expect(KNOTS[8]).toBe(1.0226481772944211);
  expect(nmgyOfMagnitude(12.6)).toBe(9120.108393559105);
});

it('keeps the last bit of the density window and survey counts', () => {
  expect(window2(1.07, 9)).toBe(0.6548900082870961);
  expect(FIELD_BINS[8]!.observedDeg2).toBe(341817.28081752616);
});

it('keeps the last bit of the fractional level of a web cell', () => {
  expect(vtLevel(0.12, -2, 12)).toBe(-0.2630344058337939);
});

it('keeps the last bit of the brightness of the early sky', () => {
  expect(firstLight(3800, 0.76)).toBe(3899.7865230526636);
});

it('keeps the last bit of the integrated turns during formation', () => {
  expect(turnsAhead(ageMyr => ageMyr * ageMyr * 1e-10, 0, 0, 44)).toBe(14261357.718927905);
});

it('keeps the last bit of the direction of a catalogue member', () => {
  expect(direction({ hi: 17, lo: 52 }, 3)).toEqual([-0.7690784212193824, -0.24315061641491395, 0.5910974198486656]);
});

it('keeps the last bit of the Wolf-Rayet mass threshold', () => {
  expect(wolfRayetMinMassSuns(-0.67)).toBe(54.05847178290409);
});

it('keeps the last bit of the inclination and mass scales of a system', () => {
  expect(acos(0.99)).toBe(0.1415394733244273);
  expect(ten(0.69)).toBe(4.897788193684462);
});

it('keeps the last bit of the interpolated light at a wavelength', () => {
  expect(lightAt([1, 2, 3, 4, 5, 6, 7, 8], 0, 0.38)).toBe(3.219188482430303);
});

it('keeps the last bit of the atomic hydrogen in a galaxy', () => {
  expect(coldGas({ hi: 17, lo: 56 }, 1e10, 4, 10, 0, -0.1, 0.22).hi).toBe(1488244248.1247067);
});
