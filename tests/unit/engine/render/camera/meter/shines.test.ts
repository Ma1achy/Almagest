import { describe, expect, it } from 'vitest';
import { lookedAt, lookNumbers, meterNumbers } from '../../../../../../src/engine/render/camera/developed/numbers';
import { LOOKS, lookUniform } from '../../../../../../src/engine/render/camera/graph/looks';
import { turnedShare } from '../../../../../../src/engine/render/camera/meter/daylight';
import { newTone, screenOf } from '../world-film';
import { cd, fresh, H, histogram, step, uniform, W, type Patch } from './planet';

const curve = (x: number) => { const y = .72 * x; return Math.min(1, y * (2.51 * y + .03) / (y * (2.43 * y + .59) + .14)); };
const display = (y: number) => y <= .0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - .055;
// source: a white card in full sun at one au, 133,000 lux / pi
const SUN = cd(133_000 / Math.PI);
type Part = readonly [part: number, ofCard: number];

// a scene in the sun, its parts as shares of a white card that lies there; `card` is what the sun gives that card of its whole light, `turned` what it gives one turned half-way to it
function inSun(parts: readonly Part[], card = 1, turned = card) {
  const numbers = uniform({ world: 1 }), white = card * SUN;
  numbers.set([SUN, 1, 1, 8, 1, 1], 52);
  numbers.set([white, white / 1.7, 0, 1, turned * SUN], 72);
  const state = step(numbers, histogram(parts.map(([part, x]) => [part, x * white] as Patch), numbers)), unit = state[148]!, held = state[154]!;
  const given = held > 1 ? Math.log2(held) / (Math.log2(1.7 / .42) + Math.log2(held)) : 0;
  return { closes: Math.log2(unit / (white / 1.7)), shown: (x: number) => display(curve(x * white / unit * (1 + (x * white / unit / .42) ** 2) ** (-given / 2))) };
}
const day = (source: number, part: number) => inSun([[part, source], [.6 - part, .25], [.4, .1]]);

describe('what shines by itself', () => {
  it('may burn out while it is small, and leaves sky and land as light as they are', () => {
    const before = day(.25, 0);
    for (const source of [30, 300]) for (const part of [.001, .003, .007, .02]) {
      const { shown, closes } = day(source, part);
      expect(closes, `${source} cards on ${part}`).toBeLessThan(1 / 3);
      expect(shown(.25)).toBeGreaterThan(before.shown(.25) - .06);
      expect(shown(source)).toBeGreaterThan(.97);
    }
  });

  it('leads the exposure once it is half of what is lit, and keeps its own shading then', () => {
    const { shown } = inSun([[.35, 300], [.25, 150], [.4, .1]]);
    expect(shown(300)).toBeLessThan(.96);
    expect(shown(300) - shown(150)).toBeGreaterThan(.04);
  });

  it('moves the exposure softly and one way as it grows brighter or larger', () => {
    for (const part of [.003, .01, .03, .1, .25]) {
      const closes = Array.from({ length: 66 }, (_, k) => day(1.2 + .02 * k, part).closes);
      closes.slice(1).forEach((now, i) => { expect(now - closes[i]!, `${part} ${i}`).toBeGreaterThan(-.02); expect(now - closes[i]!, `${part} ${i}`).toBeLessThan(.12); });
    }
    const grows = Array.from({ length: 56 }, (_, k) => day(30, .01 * k).closes);
    grows.slice(1).forEach((now, i) => { expect(now - grows[i]!, String(i)).toBeGreaterThan(-.02); expect(now - grows[i]!, String(i)).toBeLessThan(.5); });
  });

  it('leaves the sky round a low sun as a sky', () => {
    const body = { gravity: 9.80665, air: { pressurePa: 101325, temperatureK: 288, molarKg: .029, rayleighM2: 4.4e-31, dust: { depth: .1, radiusUm: .35, variance: .25, index: 1.42, absorbs: [] } } };
    const turned = turnedShare({ body, sunUp: Math.sin(12 * Math.PI / 180), farRadii: 1, ground: 1 });
    expect(turned).toBeGreaterThan(.25);
    expect(turned).toBeLessThan(.4);
    const { shown } = inSun([[.0005, 3000], [.003, 30], [.01, 6], [.03, 2.5], [.1, .8], [.45, .25], [.4, .12]], .127, turned);
    expect(shown(.25)).toBeGreaterThan(.35);
    expect(shown(6) - shown(2.5)).toBeGreaterThan(.03);
  });

  // source: MEASURED in the solved sky of a sun one degree up, over haze of .05, .1 and .2; on a photograph of that height the sky away from it stands at .41 to .54 of white
  it('shows the sky of a sun on the horizon as light through clear air as through haze', () => {
    const parts = [.001, .004, .01, .03, .08, .2, .25, .18, .245], skies = [[8199, 3158, 1194, 577, 372, 225, 127, 78, 5], [3751, 1724, 843, 472, 318, 205, 125, 79, 5], [878, 590, 415, 304, 230, 164, 109, 72, 5]];
    const away = skies.map(sky => inSun(sky.map((light, k) => [parts[k]!, light] as const), 2.07e-4, 5.92e-3).shown(75));
    away.forEach(light => { expect(light).toBeGreaterThan(.38); expect(light).toBeLessThan(.62); });
    expect(Math.max(...away) - Math.min(...away)).toBeLessThan(.12);
  });

  // source: MEASURED in the drawing of a Shuttle 3.7 s after lift-off, sun 21.5 degrees up: .6 % of it over four white cards, 2.5 % over two, 5.9 % over 1.5, 11.8 % over one; on the photograph of that moment, STS-41-D 41d-3087, the day stays a day
  it('leaves the day a day round the lit smoke of a launch', () => {
    const level = Math.sin(21.5 * Math.PI / 180), { shown } = inSun([[.001, 30], [.005, 8], [.019, 2.8], [.034, 1.7], [.059, 1.2], [.45, .3], [.432, .1]], .62 * level, .62 * .5);
    expect(shown(.9)).toBeGreaterThan(.8);
    expect(shown(.18)).toBeGreaterThan(.4);
  });

  it('keeps the shading of a cloud deck and of snow in the sun, and lets their rims and the glints of a sea go', () => {
    const deck = inSun([[.55, 1.05], [.1, .8], [.02, 1.9], [.33, .2]]), glints = inSun([[.02, 40], [.58, .04], [.4, .25]]);
    expect(deck.shown(1.05)).toBeLessThan(.93);
    expect(deck.shown(1.05) - deck.shown(.8)).toBeGreaterThan(.03);
    expect(glints.closes).toBeLessThan(1 / 3);
    expect(glints.shown(40)).toBeGreaterThan(.97);
  });
});

describe('what no sun lights', () => {
  const rings = 24, form = (part: number, decades: number): Part[] => Array.from({ length: rings }, (_, k) => [part * (2 * k + 1) / rings ** 2, 10 ** (-decades * (k + .5) / rings)] as const);
  const places = [.05, .2, .35, .5];
  const disc = (part: number, decades: number, top: number) => {
    const numbers = uniform({ world: 1 });
    numbers.set([32 * top, .99, 8, 3], 52);
    const state = step(numbers, histogram([...form(part, decades).map(([a, x]) => [a, x * top] as Patch), [1 - part, 0]], numbers));
    return screenOf(newTone(), 'look_encoded', lookUniform({ ...LOOKS.world, film: 'disc-volume' }, 270, 1), state, places.map(r => ({ light: [0, 1, 2].map(() => 10 ** (-decades * r) * top), at: [240, 135] as const }))).map(([, g]) => g!);
  };
  const signature = (part: number, decades: number, top: number, system = false) => {
    const numbers = meterNumbers(lookedAt(undefined, 'signature').obs, W, H);
    numbers[47] = Number(system);
    const state = step(numbers, histogram([...form(part, decades).map(([a, x]) => [a, x * top] as Patch), [1 - part, 0]], numbers), fresh());
    return screenOf(newTone(), 'look_encoded', lookNumbers('signature', H), state, places.map(r => ({ light: [0, 1, 2].map(() => 10 ** (-decades * r) * top), at: [240, 135] as const }))).map(([, g]) => g!);
  };

  it('keeps the shading of a bright form on black, however small it stands there', () => {
    for (const [look, top] of [[disc, cd(1e6)], [signature, cd(1e-2)]] as const) for (const part of [.01, .05, .2, .6]) for (const decades of [2, 3]) {
      const seen = look(part, decades, top);
      expect(seen[0], `${look.name} ${part} ${decades}`).toBeLessThan(.99);
      expect(seen[0]! - seen[3]!, `${look.name} ${part} ${decades}`).toBeGreaterThan(.07);
    }
  });

  it('keeps it within a system of stars too from a twentieth of the view up, with its own star as a point in it', () => {
    for (const part of [.05, .1, .2, .6]) for (const decades of [2, 3]) {
      const seen = signature(part, decades, cd(100), true);
      expect(seen[0], `${part} ${decades}`).toBeLessThan(.995);
      expect(seen[0]! - seen[3]!, `${part} ${decades}`).toBeGreaterThan(.08);
    }
    const numbers = meterNumbers(lookedAt(undefined, 'signature').obs, W, H), white = (star: Patch[]) => step(numbers, histogram([...form(.1, 2).map(([a, x]) => [a, x * cd(100)] as Patch), ...star, [.89, 0]], numbers), fresh())[6]!;
    numbers[47] = 1;
    expect(Math.abs(Math.log2(white([[2e-4, cd(1e9)]]) / white([])))).toBeLessThan(1);
  });

  it('keeps the face of a star that fills a third of the view, with its glow round it', () => {
    const numbers = uniform({ world: 1 }), face = cd(1.5e9), curveOf = (parts: Patch[]) => { const unit = step(numbers, histogram(parts, numbers))[148]!; return (x: number) => display(curve(x / unit)); };
    numbers.set([SUN, 1, 1, 8], 52);
    const shown = curveOf([[.25, face], [.08, .5 * face], [.3, 1e-6 * face], [.37, 0]]);
    expect(shown(face)).toBeLessThan(.985);
    expect(shown(face) - shown(.5 * face)).toBeGreaterThan(.04);
  });

  it('leaves a night side with its towns a night', () => {
    const numbers = uniform({ world: 1 });
    numbers.set([SUN, 1, 1, 8, 1, 1], 52);
    const land = cd(3e-4), towns = cd(2), { 148: unit, 152: shade } = step(numbers, histogram([[.9, land], [.01, towns], [.09, 0]], numbers));
    expect(shade! * display(curve(land / unit!))).toBeLessThan(.12);
  });
});
