import { expect, it } from 'vitest';
import { interpolateAt } from '../../../../../../src/core/physics/light/emission/bands';
import { cie } from '../../../../../../src/core/physics/light/cie';
import { planckUm } from '../../../../../../src/core/physics/light/planck';
import { skyBandsUm, skyShares, starKelvin, starShares } from '../../../../../../src/engine/render/light/sky/bands';
import sixteen from '../../../../../fixtures/weather/sixteen-skies.json';

const SEEN_UM = Array.from({ length: 81 }, (_, i) => .38 + .005 * i);
const seen = (light: (um: number) => number) => {
  const [x, y, z] = SEEN_UM.reduce<[number, number, number]>((sum, um) => { const [a, b, c] = cie(um), l = light(um); return [sum[0] + a * l, sum[1] + b * l, sum[2] + c * l]; }, [0, 0, 0]);
  return { x: x / (x + y + z), y: y / (x + y + z), light: y };
};
const { um: sixteenUm, skies } = sixteen;
const logs = sixteenUm.map(Math.log);
const errors = (kelvin: number, read: (bands: readonly number[]) => (um: number) => number) => skies.map(({ sky, upDeg, asideDeg, ofStar }) => {
  const truth = (um: number) => Math.exp(interpolateAt(logs, ofStar.map(Math.log), Math.log(um))) * planckUm(um, kelvin);
  const a = seen(truth), b = seen(read(skyBandsUm.map(um => ofStar[sixteenUm.indexOf(um)]! * planckUm(um, kelvin))));
  return { name: `${sky} ${upDeg}/${asideDeg}`, colour: Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)), light: Math.abs(b.light / a.light - 1) };
});
const ours = (kelvin: number) => errors(kelvin, bands => um => starShares(um, kelvin).reduce((sum, share, k) => sum + share * bands[k]!, 0));
const most = (rows: ReturnType<typeof errors>, of: 'colour' | 'light') => Math.max(...rows.map(row => row[of]));
const mean = (rows: ReturnType<typeof errors>, of: 'colour' | 'light') => rows.reduce((sum, row) => sum + row[of], 0) / rows.length;

it('sees clear, hazy and dusty skies, a low sun and a dusk in their own colour, under a red star, the Sun and a blue one', () => {
  for (const kelvin of [3000, 5772, 9000]) {
    const now = ours(kelvin), line = errors(kelvin, bands => um => interpolateAt(skyBandsUm, bands, um));
    console.log(kelvin, 'colour', mean(now, 'colour').toFixed(4), 'most', most(now, 'colour').toFixed(4), 'light', most(now, 'light').toFixed(3), '| straight lines between the bands', mean(line, 'colour').toFixed(4), most(line, 'colour').toFixed(4), most(line, 'light').toFixed(3));
    expect(mean(now, 'colour')).toBeLessThan(.0025);
    expect(most(now, 'colour')).toBeLessThan(.009);
    expect(most(now, 'light')).toBeLessThan(.03);
    expect(mean(line, 'colour'), 'straight lines are worse').toBeGreaterThan(1.5 * mean(now, 'colour'));
  }
});

it('keeps each band as it is, an even haze even, and knows a star by its bands', () => {
  skyBandsUm.forEach((um, band) => { skyShares(um).forEach((share, k) => { expect(share).toBeCloseTo(Number(k === band), 9); }); });
  for (const um of SEEN_UM) expect(skyShares(um).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
  for (const kelvin of [2600, 5772, 30000]) expect(starKelvin(skyBandsUm.map(um => planckUm(um, kelvin))) / kelvin).toBeCloseTo(1, 4);
  expect(starKelvin([0, 0, 0, 0])).toBe(5772);
});
