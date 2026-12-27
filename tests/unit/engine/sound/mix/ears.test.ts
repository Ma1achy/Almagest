import { expect, it } from 'vitest';
import { sphereMagnitude } from '../../../../../src/engine/sound/mix/sphere.hot';
import { behind, heard, levelDb, scene, tone, towards, way } from './ears-kit';

// source: rigid sphere of 0.0875 m in air of 343.2 m/s, Hankel series worked out apart from the engine with mpmath to 60 digits; dB against the free field at its middle, at 0, 45, 90, 135 and 180 degrees from the ear.
const EXACT_DB: [radii: number, hz: number, db: number[]][] = [
  [1.5, 125, [12.79, 4.0, -2.86, -6.24, -7.24]], [1.5, 1000, [13.89, 5.2, -3.23, -8.81, -6.67]], [1.5, 4000, [15.06, 6.17, -4.35, -13.81, -8.22]], [1.5, 8000, [15.35, 6.38, -5.88, -16.35, -11.07]],
  [3, 125, [5.06, 2.76, -0.85, -3.16, -3.9]], [3, 1000, [7.43, 4.78, -0.64, -5.45, -3.1]], [3, 4000, [9.12, 6.48, -0.46, -9.26, -3.67]], [3, 8000, [9.39, 6.98, -0.92, -10.85, -5.59]],
  [40, 125, [0.37, 0.22, -0.08, -0.26, -0.3]], [40, 1000, [3.97, 3.33, 0.9, -2.38, 0.57]], [40, 4000, [5.91, 5.27, 2.03, -5.06, 0.64]], [40, 8000, [6.14, 5.71, 2.27, -5.85, -0.58]],
];
it.each(EXACT_DB)('has the exact sphere\'s level at %s radii and %s Hz', (radii, hz, db) => {
  const got = db.map((_, i) => 20 * Math.log10(sphereMagnitude(0.0875, radii * 0.0875, Math.cos(i * Math.PI / 4), hz, 343.2)));
  got.forEach((x, i) => { expect(x).toBeCloseTo(db[i]!, 1); });
});

it.each([30, 60, 90, 120])('gives two ears the exact sphere\'s difference in level at %s degrees', deg => {
  for (const hz of [250, 1000, 4000]) {
    const out = heard(scene([way('a', towards(deg), 3.5)]), tone(hz)), side = Math.sin(deg * Math.PI / 180);
    const exact = 20 * Math.log10(sphereMagnitude(0.0875, 3.5, side, hz, 343.2) / sphereMagnitude(0.0875, 3.5, -side, hz, 343.2));
    expect(Math.abs(levelDb(out.rightPa) - levelDb(out.leftPa) - exact), `${hz} Hz`).toBeLessThan(0.4);
  }
});

// source: phase of the same series between the two ears, 40 radii off, in microseconds.
const EXACT_US: [deg: number, hz: number, us: number][] = [[90, 125, 770.7], [90, 250, 779.9], [90, 500, 759.3], [90, 1000, 705], [30, 250, 396.2], [30, 500, 398.4], [60, 250, 678.9], [60, 500, 668]];
it.each(EXACT_US)('gives two ears the exact sphere\'s time at %s degrees and %s Hz', (deg, hz, us) => {
  const out = heard(scene([way('a', towards(deg), 3.5)]), tone(hz));
  const off = behind(out.rightPa, out.leftPa, hz) * 1e6 - us;
  expect(Math.abs(off - Math.round(off * hz / 1e6) * 1e6 / hz)).toBeLessThan(22);
});
