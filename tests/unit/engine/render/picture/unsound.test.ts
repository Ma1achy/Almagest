import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { resolveUniformWords, HISTORY_PIXEL_BYTES, METER_WORDS } from '../../../../../src/engine/render/picture/pack';
import { exposeCode, exposeUniformWords, resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const WIDE = 64, HIGH = 48, WORDS = 12, TILE = 16, NONE = [NaN, Infinity, -Infinity];
const inTile = (i: number) => i % WIDE < TILE && Math.floor(i / WIDE) < TILE;

function picture(spoilt: (channel: number, i: number) => number) {
  const floats = new Float32Array(WIDE * HIGH * WORDS), words = new Uint32Array(floats.buffer);
  for (let i = 0; i < WIDE * HIGH; i++) {
    const light = 2 + Math.sin(i * .37) + i / 400;
    for (let c = 0; c < 3; c++) floats[WORDS * i + c] = inTile(i) ? spoilt(c, i) : light * (1 + .2 * c);
    words[WORDS * i + 7] = 3;
  }
  return floats;
}

function shown(light: Float32Array, code = exposeCode()) {
  const uniform = exposeUniformWords(WIDE, HIGH, 'light', { gain: 1 }, undefined, 0, HIGH, [[.5, .3, .2], [.2, .6, .2], [.1, .2, .7]]), meter = new Uint32Array(METER_WORDS), screen = new Uint32Array(1 + WIDE * HIGH), exec = new WgslExec(new WgslParser().parse(code));
  const run = (entry: string, size: [number, number, number]) => { exec.dispatchWorkgroups(entry, size, { 0: { 0: { uniform }, 1: light, 2: meter, 3: screen } }); };
  run('meterClear', [Math.ceil(METER_WORDS / 64), 1, 1]);
  run('meterBins', [WIDE / 8, HIGH / 8, 1]);
  run('meterSolve', [1, 1, 1]);
  run('developScreen', [WIDE / 8, HIGH / 8, 1]);
  return { reference: new Float32Array(meter.buffer)[259]!, screen };
}

it('leaves light that is infinite or no number out of the exposure, and shows the rest as without it', () => {
  const without = shown(picture(() => 0));
  expect(without.reference).toBeGreaterThan(1);
  for (const none of NONE) for (const channel of [0, 1, 2]) {
    const light = picture(c => c === channel ? none : 3), seen = shown(light);
    expect(seen.reference).toBe(without.reference);
    expect(seen.screen).toEqual(without.screen);
  }
  const old = shown(picture(() => Infinity), exposeCode().replaceAll(' && !pic_unsound(pix.radiance)', ''));
  expect(old.reference, 'one tile of infinite light took the exposure with it').toBeGreaterThan(1e20);
}, 60_000);

it('counts the pixels of such light in the finished picture and names one of them', () => {
  const side = 16, at = 5 * side + 9, floats = new Float32Array(side * side * WORDS), words = new Uint32Array(floats.buffer), hits = new Float32Array(20 * side * side), left = new Uint32Array(13);
  for (let i = 0; i < side * side; i++) {
    floats.set([1, 1, 1, 1e38, 1, 1, 1], WORDS * i);
    words[WORDS * i + 9] = 30 << 4 | 5;
    words[WORDS * i + 11] = 2 | 4;
    hits.set([10], 20 * i);
  }
  hits[20 * at + 9] = Infinity;
  words[WORDS * 3 + 11] = 4 | 32768;
  new WgslExec(new WgslParser().parse(resolveCode())).dispatchWorkgroups('resolvePicture', [2, 2, 1], {
    0: { 0: { uniform: resolveUniformWords(side, side, 4, true, 0, side, 1, undefined, 5) }, 1: floats, 2: hits, 3: new Float32Array(side * side * HISTORY_PIXEL_BYTES / 4), 4: new Float32Array(floats.length), 5: left, 6: new Uint32Array(side * side) },
  });
  const rays = side * side - 1;
  expect([...left]).toEqual([0, 0, 0, 1, 0, 2, at + 1, 0, 0, rays, 30 * rays, 10 * rays, 0]);
});
