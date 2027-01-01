import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { METER_WORDS } from '../../../../../src/engine/render/picture/pack';
import { exposeCode, exposeUniformWords } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 16, WORDS = 12;
const PLACE = 'let place = spread_place(mean, square, rank, METER_STEPS);';
const exec = new WgslExec(new WgslParser().parse(exposeCode())), byRank = new WgslExec(new WgslParser().parse(exposeCode().replace(PLACE, 'let place = rank;')));
function reference(light: (i: number) => number, clears = false, by = exec): number {
  const floats = new Float32Array(SIDE * SIDE * WORDS), meter = new Uint32Array(METER_WORDS).fill(clears ? 7 : 0), screen = new Uint32Array(1 + SIDE * SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) floats.fill(light(i), WORDS * i, WORDS * i + 3);
  const uniform = exposeUniformWords(SIDE, SIDE, 'light', { gain: 1 }), run = (entry: string, size: [number, number, number]) => { by.dispatchWorkgroups(entry, size, { 0: { 0: { uniform }, 1: floats, 2: meter, 3: screen } }); };
  if (clears) run('meterClear', [Math.ceil(METER_WORDS / 64), 1, 1]);
  run('meterBins', [SIDE / 8, SIDE / 8, 1]);
  run('meterSolve', [1, 1, 1]);
  return Math.log2(new Float32Array(meter.buffer)[259]!);
}
const scattered = (i: number) => ((i * 0.6180339887) % 1);
const scenes: Readonly<Record<string, (i: number) => number>> = {
  'one even wall': () => 1,
  'a wall and its noise': i => 2 ** (.3 * (scattered(i) - .5)),
  'ground, sky and a lamp': i => i < 160 ? .1 * 2 ** scattered(i) : i < 250 ? .8 * 2 ** (.2 * scattered(i)) : 300,
  'every second pixel dark': i => i % 2 ? 1 : .01,
};

it.each(Object.entries(scenes))('reads light that rises through twenty stops without a step, %s', (_, scene) => {
  const RISE = .1, from = -6;
  let was = reference(i => scene(i) * 2 ** from), most = 0, low = Infinity, high = -Infinity;
  for (let stops = from + RISE; stops <= from + 20; stops += RISE) {
    const now = reference(i => scene(i) * 2 ** stops);
    most = Math.max(most, Math.abs(now - was - RISE));
    low = Math.min(low, now - stops);
    high = Math.max(high, now - stops);
    was = now;
  }
  console.log(_, 'step beyond the rise', most.toFixed(4), 'reading against the light', low.toFixed(3), high.toFixed(3));
  expect(most).toBeLessThan(.05);
  expect(high - low).toBeLessThan(.1);
}, 120_000);

it('reads one scene twice alike, and an even wall as the light that it has', () => {
  const scene = scenes['ground, sky and a lamp']!;
  expect(reference(scene, true)).toBe(reference(scene));
  for (const stops of [-40, -3.3, 0, .41, 17.77, 60]) expect(Math.abs(reference(() => 2 ** stops) - stops)).toBeLessThan(.01);
});

it('finds the steps of a meter that knows only how many pixels a bin holds', () => {
  let most = 0, was = reference(() => 1, false, byRank);
  for (let stops = .1; stops < 2; stops += .1) { const now = reference(() => 2 ** stops, false, byRank); most = Math.max(most, Math.abs(now - was - .1)); was = now; }
  expect(most).toBeGreaterThan(.5);
});
