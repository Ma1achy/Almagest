import { expect, it } from 'vitest';
import { litShare } from '../../../../../../src/engine/render/camera/meter/daylight';
import { cd, histogram, step, uniform, type Patch } from './planet';

const curve = (x: number) => { const y = .72 * x; return y * (2.51 * y + .03) / (y * (2.43 * y + .59) + .14); };
const display = (light: number) => { const y = curve(light); return y <= .0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - .055; };
// source: a white card in full sun at one au, 133,000 lux / pi
const CARD = cd(133_000 / Math.PI);
const meter = (patches: Patch[], lit = 1, { ground = 0, before = false, stops = 0 } = {}) => {
  const numbers = uniform({ world: 1 }), card = CARD * lit;
  numbers.set([CARD, 1, 1, 8, 1, ground], 52);
  if (!before && lit > 0) numbers.set([card, card / 1.7 / 2 ** stops, 0, 1], 72);
  const state = step(numbers, histogram(patches, numbers));
  return { unit: state[148]!, shown: (light: number) => display(light / state[148]!) };
};
// source: MEASURED on the page at bone-orbit (31 December 2026), the sea and its bare floor against the light of a white card there, 239, 218 and 119 W/m2/sr; cloud as in the mean of thick ones
const [SEA, SAND, CLOUD] = [.0042, .12, .72].map(share => share * CARD) as [number, number, number];
const bare: Patch[] = [[.5, SEA], [.2, SAND], [.3, 0]], cloudy: Patch[] = [[.4, SEA], [.1, SAND], [.2, CLOUD], [.3, 0]];

it('shows the same sea on a planet of bare sand and on one with clouds', () => {
  const a = meter(bare), b = meter(cloudy);
  expect(Math.abs(a.shown(SEA) - b.shown(SEA))).toBeLessThan(.02);
  expect(a.shown(SEA)).toBeLessThan(.12);
  expect(Math.abs(a.shown(SAND) - b.shown(SAND))).toBeLessThan(.06);
  expect(b.shown(CLOUD)).toBeGreaterThan(.8);
  expect(meter(bare, 1, { before: true }).unit * 2, 'the meter without the law opens more than a stop further').toBeLessThan(a.unit);
});

it('stands a card in the sun at white and never above, whatever dark ground fills the view', () => {
  for (const ground of [.04, .1, .2, .4]) {
    const { shown } = meter([[1, ground * CARD]]);
    expect(shown(CARD)).toBeLessThan(.94);
  }
});

it('shows a field of snow white, not grey', () => {
  const snow = .8 * CARD;
  expect(meter([[1, snow]]).shown(snow)).toBeGreaterThan(.88);
  expect(meter([[1, snow]], 1, { before: true }).shown(snow)).toBeLessThan(.75);
});

it('leaves a design with three stops of its own as bright as its old picture, from dark ground to snow', () => {
  for (const ground of [.06, .12, .3, .6, .8]) for (const patches of [[[1, ground * CARD]], [[.5, ground * CARD], [.3, ground * CARD / 6], [.2, 0]]] as Patch[][])
    expect(Math.abs(Math.log2(meter(patches, 1, { stops: 3 }).unit / meter(patches, 1, { before: true }).unit)), `${ground}`).toBeLessThan(1 / 3);
});

it('leaves the night, a room and far worlds to the light they have', () => {
  for (const light of [2 ** -18, 2 ** -12, 2 ** -9.3]) for (const patches of [[[1, light * CARD]], [[.3, light * CARD], [.7, light * CARD / 30]]] as Patch[][])
    expect(meter(patches).unit).toBe(meter(patches, 1, { before: true }).unit);
  expect(meter([[1, .2 * CARD]], 0).unit).toBe(meter([[1, .2 * CARD]], 1, { before: true }).unit);
});

it('goes over the terminator without a jump, on the ground and as the lit part leaves the view', () => {
  const smooth = (units: readonly (readonly [now: number, before: number])[], most: number) => units.slice(1).forEach(([now, before], i) => {
    const step = (a: number, b: number) => Math.abs(Math.log2(a / b));
    expect(step(now, units[i]![0]), `step ${i}`).toBeLessThan(Math.max(most, step(before, units[i]![1]) + .01));
  });
  const both = (patches: Patch[], lit = 1, ground = 0) => [meter(patches, lit, { ground }).unit, meter(patches, lit, { ground, before: true }).unit] as const;
  const earth = { air: { pressurePa: 101325, temperatureK: 288, molarKg: .029, rayleighM2: 1e-31, dust: { depth: .1, radiusUm: 1, variance: .3, index: 1.5, absorbs: [] } }, gravity: 9.80665 };
  smooth(Array.from({ length: 120 }, (_, i) => {
    const sunUp = Math.sin((20 - i / 4) * Math.PI / 180), lit = litShare({ body: earth, sunUp, farRadii: 1, ground: 1 });
    // source: Rozenberg (1966), Twilight, a clear sky falls about a factor of ten in three degrees below the horizon
    const twilight = 4e-3 * 10 ** (Math.min(0, 20 - i / 4) / 3);
    return both([[1, .2 * CARD * (lit + twilight)]], lit, 1);
  }), .4);
  smooth(Array.from({ length: 60 }, (_, i) => both([[1, .2 * CARD * 2 ** (-i / 4)]])), .9);
});

it('knows how much of the sun reaches the ground', () => {
  const airless = { ground: 1, farRadii: 1, body: {} }, earth = { ground: 1, farRadii: 1, body: { gravity: 9.80665, air: { pressurePa: 101325, temperatureK: 288, molarKg: .029, rayleighM2: 1e-31, dust: { depth: 0, radiusUm: 1, variance: .3, index: 1.5, absorbs: [] } } } };
  expect(litShare({ ...airless, sunUp: .5 })).toBeCloseTo(.5, 6);
  expect(litShare({ ...airless, sunUp: -.1 })).toBeCloseTo(0, 6);
  // source: Haurwitz (1945), 1098 W/m2 at the zenith less the slant, of 1361
  expect(litShare({ ...earth, sunUp: 1 })).toBeCloseTo(1098 / 1361 * Math.exp(-.057), 6);
  expect(litShare({ ...earth, ground: 0, farRadii: 3, sunUp: 0 }), 'from space the lit limb counts').toBeGreaterThan(.9);
});

it('lets an eye open two stops further than a camera', () => {
  const numbers = uniform({ wide: true }), dim: Patch[] = [[1, .05 * CARD]], white = (stops: number) => {
    const u = numbers.slice();
    u.set([CARD, 0, CARD / 2 ** stops, 1], 72);
    return step(u, histogram(dim, u))[6]!;
  };
  expect(white(0)).toBeCloseTo(CARD, -5);
  expect(white(2)).toBeLessThan(white(0) / 2);
  expect(white(2)).toBeGreaterThanOrEqual(CARD / 4 * .999);
});
