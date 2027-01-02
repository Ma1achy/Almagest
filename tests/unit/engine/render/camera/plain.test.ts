import { expect, it } from 'vitest';
import { lookNumbers, lookedAt, meterNumbers } from '../../../../../src/engine/render/camera/developed/numbers';
import { LOOKS, lookUniform } from '../../../../../src/engine/render/camera/graph/looks';
import { linearToSrgbScalar } from '../../../../../src/core/physics/light/srgb.twin';
import { filmTone, record, neutral } from '../../../../../src/engine/render/picture/camera';
import { able } from '../../../helpers/native';
import { pageFilm, whiteCardWm2Sr, type SheetWorld } from '../../../helpers/sheets/page-film';
import { valueOf } from '../../../names/value';
import { fresh, histogram, step, W, H, type Patch } from './meter/planet';
import { newTone, screenOf } from './world-film';

const SIZE = { width: 80, height: 60, focalPx: 80 }, pixels = SIZE.width * SIZE.height;
const scene = (world: SheetWorld, shares: readonly (readonly [part: number, share: number])[], look: 'plain' | 'signature', scale = 1) => {
  const white = whiteCardWm2Sr(world, look), ends = shares.map(([part], i) => shares.slice(0, i).reduce((sum, [p]) => sum + p, part) * pixels);
  const of = (i: number) => shares[Math.min(shares.length - 1, ends.findIndex(end => i < end))]![1];
  const { shown } = pageFilm({ ...SIZE, radianceWm2Sr: Float32Array.from({ length: 3 * pixels }, (_, k) => scale * of(Math.floor(k / 3)) * white[k % 3]!) }, world, look);
  return (share: number) => shown(white.map(x => share * scale * x));
};

it.runIf(able)('stands by day at the light that falls: grey in the middle, white below the end, and dark ground dark', () => {
  for (const [sunUpDeg, below] of [[65, 1 / 3], [21.5, 2 / 3]] as const) {
    const shown = scene({ sunUpDeg }, [[.65, .2], [.3, .12], [.05, .9]], 'plain'), sea = scene({ sunUpDeg }, [[1, .03]], 'plain');
    console.log(sunUpDeg, 'plain', [.03, .18, .9].map(x => shown(x)[1]!.toFixed(3)).join(' '), 'only sea', sea(.03)[1]!.toFixed(3));
    // source: OURS, a third of a stop is the step of a camera's dial; auto-exposure-hist.wgsl aim_shade darkens the picture as the day fades, by .92 at this low sun
    for (const share of [.18, .9]) for (const [stops, side] of [[-below, 1], [1 / 3, -1]] as const)
      expect(side * (shown(share)[1]! - linearToSrgbScalar(filmTone(share * 2 ** stops))), `${sunUpDeg} ${share}`).toBeGreaterThan(0);
    expect(sea(.03)[1], 'the middle of the picture is not made grey').toBeLessThan(.3);
    expect(Math.max(...shown(.9)) - Math.min(...shown(.9))).toBeLessThan(.03);
  }
}, 120_000);

it.runIf(able)('keeps a night dark', () => {
  const world = { sunUpDeg: -30 }, high = whiteCardWm2Sr({ sunUpDeg: 65 }, 'plain'), light = high.map(x => x * 1e-7);
  const { shown } = pageFilm({ ...SIZE, radianceWm2Sr: Float32Array.from({ length: 3 * pixels }, (_, k) => light[k % 3]!) }, world, 'plain');
  console.log('night', shown(light)[1]!.toFixed(3));
  expect(shown(light)[1]).toBeLessThan(.3);
}, 120_000);

it.each(['plain', 'signature'] as const)('darkens the picture of a dark ground, and keeps what shines there white, in the %s look', id => {
  const look = id === 'plain' ? lookNumbers(id, H) : lookUniform(LOOKS[id], H, 1, undefined, LOOKS.world), state = fresh(), tone = newTone(), at = (shade: number) => { state[146] = 1; state[152] = shade; return screenOf(tone, 'look_encoded', look, state, [.01, .03, .1, 1e3, 1e5].map(x => ({ light: [x, x, x], at: [240, 135] as const }))).map(([, g]) => g!); };
  state[6] = state[148] = 1; state[154] = 1;
  const day = at(1), night = at(.5);
  for (const i of [0, 1, 2]) expect(night[i]! / day[i]!).toBeLessThan(.8);
  for (const i of [3, 4]) expect(night[i]!).toBeGreaterThan(.95);
  expect(day[4]!).toBeGreaterThan(.95);
});

it('shows a galaxy as the neutral film did, and passes to a world without a step', () => {
  const patches: Patch[] = [[.5, 0], [.2, 3], [.15, 10], [.1, 60], [.05, 400]], obs = lookedAt(undefined, 'plain').obs, state = step(meterNumbers(obs, W, H), histogram(patches, meterNumbers(obs, W, H)), fresh());
  const levels = [3, 10, 60, 400], look = lookNumbers('plain', H), tone = newTone(), at = (held: Float32Array) => screenOf(tone, 'look_encoded', look, held, levels.map(x => ({ light: [x, x, x], at: [240, 135] as const }))).map(([, g]) => g!);
  const data = Float32Array.from(patches.flatMap(([part, x]) => Array.from({ length: Math.round(part * 1000) }, () => [x, x, x]).flat()));
  const old = valueOf(record({ radianceWm2Sr: data, width: 1000, height: 1 } as never, neutral, { gain: 1 })).rgba, now = at(state);
  const before = levels.map(x => old[4 * (data.indexOf(x) / 3) + 1]! / 255);
  console.log('galaxy', before, now);
  now.forEach((x, i) => { expect(Math.abs(x - before[i]!)).toBeLessThan(.03); });
  state[148] = state[6]! * 64; state[154] = 2; state[152] = .8;
  const steps = Array.from({ length: 51 }, (_, k) => { const held = state.slice(); held[146] = k / 50; return at(held); });
  steps.slice(1).forEach((row, k) => { row.forEach((x, i) => { expect(Math.abs(x - steps[k]![i]!)).toBeLessThan(.05); }); });
  expect(steps[50]![3]).toBeLessThan(steps[0]![3]!);
});
