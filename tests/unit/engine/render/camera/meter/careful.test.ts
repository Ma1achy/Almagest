import { expect, it } from 'vitest';
import { cd, ground, histogram, step, uniform, type Patch } from './planet';

const curve = (x: number) => { const y = .72 * x; return y * (2.51 * y + .03) / (y * (2.43 * y + .59) + .14); };
// source: a white card in full sun at one au, 133,000 lux / pi
const card = cd(133_000 / Math.PI), numbers = uniform({ world: 1 });
numbers.set([card, 1, 1, 8], 52);
// the display value, 0 to 1, of light in the picture of a world
const shown = (patches: Patch[]) => {
  const state = step(numbers, histogram(patches, numbers)), unit = state[148]!, held = state[154]!;
  const given = held > 1 ? Math.log2(held) / (Math.log2(1.7 / .42) + Math.log2(held)) : 0;
  return (light: number) => { const y = curve(light / unit * (1 + (light / unit / .42) ** 2) ** (-given / 2)); return y <= .0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - .055; };
};

it('keeps the ringlets of rings lit from behind below white and the ball before them dark, whatever faint light lies round them', () => {
  const [bright, dim, ball, haze] = [.12, .05, .004, 4e-5].map(share => share * card) as [number, number, number, number];
  const rings: Patch[] = [[.02, bright], [.015, dim], [.06, ball], [.3, haze], [.605, 0]], at = shown(rings);
  expect(at(bright)).toBeGreaterThan(.72);
  expect(at(bright)).toBeLessThan(.95);
  expect(at(ball)).toBeGreaterThan(.12);
  expect(at(ball)).toBeLessThan(.28);
  expect(at(bright) - at(dim)).toBeGreaterThan(.08);
  expect(shown([...rings.slice(0, 3), [.905, 0]])(bright)).toBeCloseTo(at(bright), 1);
});

it('stands a body that fills the view two thirds up, and keeps the white clouds on it below white', () => {
  const body = .3 * card, at = shown([[.95, body], [.05, 1.7 * body]]);
  expect(at(body)).toBeGreaterThan(.64);
  expect(at(body)).toBeLessThan(.75);
  expect(at(1.7 * body)).toBeLessThan(.9);
});

it('lets black sky have no say', () => {
  const body = .3 * card;
  expect(shown([[.1, body], [.9, 0]])(body)).toBeCloseTo(shown([[1, body]])(body), 2);
});

it('shows a star as light, near white and not at grey, and still below white', () => {
  const face = cd(1.5e9), at = shown([[.6, face], [.2, .6 * face], [.2, 0]]);
  expect(at(face)).toBeGreaterThan(.88);
  expect(at(face)).toBeLessThan(.985);
  expect(at(.6 * face)).toBeLessThan(at(face) - .03);
  expect(shown([[1, ground]])(ground)).toBeLessThan(.78);
});

it('leaves the shadows of a sunlit land deep, for there the bright matter is the wider', () => {
  const land = .3 * card, state = step(numbers, histogram([[.8, land], [.2, land / 64]], numbers));
  expect(state[154]).toBeLessThan(1.02);
});
