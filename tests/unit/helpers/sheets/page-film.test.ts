import { expect, it } from 'vitest';
import { able } from '../native';
import { pageFilm, whiteCardWm2Sr, type SheetWorld } from './page-film';

const SIZE = { width: 80, height: 60, focalPx: 80 }, pixels = SIZE.width * SIZE.height;
// a sky over dark ground, with a little that is white: shares of the picture, and what each sends back of a white card in that sun
const view = (world: SheetWorld, sky: number, scale = 1) => {
  const white = whiteCardWm2Sr(world), of = (i: number) => i < .65 * pixels ? sky : i < .95 * pixels ? .12 : .9;
  return pageFilm({ ...SIZE, radianceWm2Sr: Float32Array.from({ length: 3 * pixels }, (_, k) => scale * of(Math.floor(k / 3)) * white[k % 3]!) }, world);
};

it.runIf(able)('shows a white card just under white and a grey one near the middle, by a high sun and a low one', () => {
  for (const [sunUpDeg, sky] of [[65, .18], [65, .32], [21.5, .3]] as const) {
    const world = { sunUpDeg }, { shown, rgba } = view(world, sky), white = whiteCardWm2Sr(world), card = (share: number) => shown(white.map(x => share * x));
    expect(card(.9)[1]).toBeGreaterThan(.85);
    expect(card(.9)[1]).toBeLessThan(.95);
    expect(card(.18)[1]).toBeGreaterThan(.45);
    expect(card(.18)[1]).toBeLessThan(.65);
    expect(Math.max(...card(.9)) - Math.min(...card(.9)), 'white stays white').toBeLessThan(.02);
    expect(rgba[4 * (pixels - 1) + 1]! / 255).toBeCloseTo(card(.9)[1]!, 1);
  }
}, 120_000);

it.runIf(able)('tells light that is ten times too dim for its sun', () => {
  const world = { sunUpDeg: 65 }, white = whiteCardWm2Sr(world), right = view(world, .18), dim = view(world, .18, .1);
  expect(dim.rgba[4 * (pixels - 1) + 1]!).toBeLessThan(.75 * right.rgba[4 * (pixels - 1) + 1]!);
  expect(dim.shown(white)[1]).toBeLessThan(.97);
}, 120_000);

it.runIf(able)('develops a form on black as it is seen in space, with its shading, and inside a system where a lone star is a point in it', () => {
  const white = whiteCardWm2Sr({ sunUpDeg: 65 }), form = (i: number) => { const r = Math.hypot(i % SIZE.width - 40, Math.floor(i / SIZE.width) - 30) / 15; return r < 1.5 ? 10 ** (-2 * r) * 1e-3 : 0; };
  for (const place of ['system', 'stars'] as const) {
    const { shown } = pageFilm({ ...SIZE, radianceWm2Sr: Float32Array.from({ length: 3 * pixels }, (_, k) => form(Math.floor(k / 3)) * white[k % 3]!) }, place), at = (share: number) => shown(white.map(x => share * x))[1]!;
    expect(at(1e-3), place).toBeLessThan(.995);
    expect(at(1e-3) - at(1e-4), place).toBeGreaterThan(.08);
  }
}, 120_000);
