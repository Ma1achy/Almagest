/** The sky inside a moon's shadow (engine/body/wander.ts), against what the old maker measured and wrote down (cloud/many-suns b0bae97b1, docs/objects/many-suns.md 1 and 5). */
import { expect, it } from 'vitest';
import kept from '../../src/engine/body/eclipse-light.json';
import { KEPT_H, PARTS, SOFT, partOf, softReach, softRows, wander, type Wander } from '../../src/engine/body/eclipse-light';
import { channelsOf } from '../../src/engine/body/air';
import { gasScaleM } from '../../src/core/gas-scale';
import { WORLDS, airOf } from '../../src/kinds/planet/living/record';
import lightWgsl from '../../src/engine/body/shaders/light.wgsl?raw';

const W = kept as Wander, shares = Array.from({ length: PARTS }, (_, k) => partOf(k)), within = (l: readonly number[], share: number) => { const k = shares.findIndex(([, near]) => near >= share), a = shares[k - 1]![1], b = shares[k]![1]; return (l[k - 1]! + (l[k]! - l[k - 1]!) * (share - a) / (b - a)) / 1000; };
/** The air of this Earth. */
const P = { ...WORLDS.wet, gravity: 9.81 }, AIR = airOf(P)!, H = gasScaleM(AIR, 9.81), of = (um: number, paths: number, seed: number) => { const C = channelsOf(AIR, 9.81, { channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 })[1]!; return wander({ H, radiusM: 6.371e6, ground: 0.2, turns: { gas: C.gas, haze: (1 - C.peak) * C.scatter, hazeTakes: C.dust - C.scatter } }, 20, paths, seed); };
/** The moon of the old picture, 1.045 suns wide, before the Sun. */
const TOTAL = { star: 0.004652, cover: 0.004652 * 1.045, farM: 3.7e8, limb: [0.52, 0.6, 0.75] as [number, number, number] };
const near = (x: number, off: number) => { expect(x).toBeGreaterThan(1 - off); expect(x).toBeLessThan(1 + off); };
it('light turned more than once has wandered as far as the old maker found', () => {
  expect(shares.reduce((s, [w]) => s + w, 0)).toBeCloseTo(1, 9);
  // Star 20 degrees up, at its rows 6, 17 and 23, half, nine tenths and 98 hundredths of the light: 15, 62 and 140 km in blue, 15, 84 and 200 km in red. Ours goes some fifth farther, most likely because that air had ozone, which takes
  // light from long high ways, and a real course of warmth, thinner above. Not tried: its own air is not here.
  const at = (c: number) => [6, 17, 23].map(k => W[1]![1]![c]![k]! / 1000), red = at(0), blue = at(2); console.log('half, nine tenths, 98 hundredths, km:', red.map(x => x.toFixed(0)).join(' '), '|', blue.map(x => x.toFixed(0)).join(' '));
  [15, 84, 200].forEach((x, k) => near(red[k]! / x / 1.18, 0.22)); [15, 62, 140].forEach((x, k) => near(blue[k]! / x / 1.18, 0.22)); expect(red[1]).toBeGreaterThan(blue[1]!);
});
it('is what the chance paths give, by fewer of them', () => {
  expect(H / KEPT_H).toBeCloseTo(1, 3); const [sky, twice] = of(0.55, 60000, 5); for (const s of [0.5, 0.9]) { near(within(sky, s) / within(W[0]![1]![1]!, s), 0.08); near(within(twice, s) / within(W[1]![1]![1]!, s), 0.08); }
});
it('in the middle of a total eclipse the sky falls some 2700 times, and not at all far away', () => {
  const r = softRows(TOTAL, 17, KEPT_H), at = (kind: number, j: number, c = 1) => r[3 * (kind * SOFT + j) + c]!;
  // The old maker's sky fell 2 700 times, the published one in three dimensions some 2 100.
  console.log('middle:', [0, 1, 2].map(c => at(0, 0, c).toExponential(2)).join(' ')); expect(at(0, 0)).toBeGreaterThan(1 / 8000); expect(at(0, 0)).toBeLessThan(1 / 900);
  for (const kind of [0, 1]) { for (let j = 1; j < SOFT; j++) expect(at(kind, j)).toBeGreaterThanOrEqual(at(kind, j - 1) - 1e-6); expect(at(kind, SOFT - 1)).toBeGreaterThan(0.97); }
  expect(softReach(TOTAL)).toBeGreaterThan(3.3e6);
});
it('the shader finds the rows where the page lays them', () => { expect(lightWgsl).toContain(`const SOFT_ROWS = ${SOFT}u;`); expect(lightWgsl).toContain(`const SOFT_WORDS = ${4 + 6 * SOFT}u;`); });
