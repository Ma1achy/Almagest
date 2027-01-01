import { expect, it } from 'vitest';
import { meterNumbers } from '../../../../../../src/engine/render/camera/developed/numbers';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import { AREA as PIXEL, H, histogram, step, W, type Patch } from './planet';

const WELL_SHARE = .55, RANK = .998, AREA = 1;
const telescope = () => { const u = meterNumbers(makeDefaultObs(), W, H); u.set([7, 0, 1, 1, 1, AREA, 1e9, 100, 1, 1e9, 0, 1e-9]); u.set([1 / PIXEL, 1 / PIXEL, 1 / PIXEL, 0], 16); u.set([0, 0, 0, 1], 20); u.set([1e-9, 0, 1e9, 1], 24); return u; };
const blocks = W * H / 16, sky = .01;
// source: stars spread evenly in space, whose number above a light falls as its power -3/2
const field = (gain: number): [share: number, light: number][] => [[.9, sky * gain], ...Array.from({ length: 48 }, (_, k): [number, number] => { const s = (x: number) => .1 * (2 ** (x / 6)) ** -1.5; return [s(k) - s(k + 1), .02 * gain * 2 ** ((k + .5) / 6)]; })];
const clips = (stars: readonly [number, number][], dose: number) => stars.reduce((n, [share, light]) => n + (light * dose > 1 ? Math.round(share * blocks) : 0), 0);

it('asks no telescope programme of the page', () => { expect(meterNumbers(makeDefaultObs(), W, H)[0]).toBe(1); });

it('exposes a telescope so that the light of the 99.8th rank fills its share of the well, wherever it falls in its bin', () => {
  for (let k = 0; k < 24; k++) {
    const stars = field(2 ** (k / 24)), u = telescope(), dose = step(u, histogram(stars as Patch[], u))[2]!;
    let below = 0;
    const peak = stars.find(([share]) => (below += share) >= RANK * (1 - .1 * 2 ** -12))![1];
    expect(Math.abs(dose * peak / WELL_SHARE - 1)).toBeLessThan(.03);
    expect(clips(stars, dose)).toBeLessThan(.001 * blocks);
  }
});
