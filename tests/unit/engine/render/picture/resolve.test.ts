import { CUT_PIXEL_AT, MEAN_RAYS_AT, TAIL_WORDS } from '../../../../../src/engine/render/picture/work-bounds';
import { able, drawNative } from '../../../helpers/native';
import { describe, expect, it } from 'vitest';
import { HISTORY_PIXEL_BYTES, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import radiance from '../../../../../src/engine/render/picture/radiance.wgsl?raw';
import { resolveCode } from '../../../../../src/engine/render/picture/shader-code';

const SIDE = 8, WORDS = 12, TRACED = 2, HISTORY = 4;

const TRACE = `${radiance}
@group(0) @binding(0) var<storage, read> met: array<SparsePixel>;
@group(0) @binding(1) var<storage, read_write> rays: array<SparsePixel>;
@compute @workgroup_size(1) fn trace(@builtin(global_invocation_id) at: vec3u) {
  if ((met[at.x].flags & FLAG_TRACED) == 0u) { return; }
  let stops = pic_stops(met[at.x].radiance, rays[at.x]);
  rays[at.x] = met[at.x];
  rays[at.x].flags |= stops;
}`;
/** Lays the rays that have come over what stood in their pixels, as the walk of the rays does. */
const trace = (stood: Float32Array, met: Float32Array) => drawNative(TRACE, [met, stood], [met.length / WORDS, 1], 1);

const history = () => new Float32Array(SIDE * SIDE * HISTORY_PIXEL_BYTES / 4);

it.runIf(able)('shows between its rays what they say now, keeps what stood there where they say nothing new, and leaves a star in its own pixel', () => {
  const run = (now: number, before: number, light: number, was: number, star = light) => {
    const met = new Float32Array(SIDE * SIDE * WORDS), stood = new Float32Array(met.length);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const traced = i % 4 === 0 && Math.floor(i / SIDE) % 4 === 0, value = i ? light : star;
      met.set([value, value, value, now, 1, 1, 1], WORDS * i);
      stood.set([was, was, was, before, 1, 1, 1], WORDS * i);
      new Uint32Array(met.buffer)[WORDS * i + 11] = traced ? TRACED | HISTORY : 0;
      new Uint32Array(stood.buffer)[WORDS * i + 11] = HISTORY | 256;
    }
    const out = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE), trace(stood, met), new Float32Array(20), history(), new Float32Array(met.length), new Uint32Array(3), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
    return out[WORDS * (2 * SIDE + 2)]!;
  };
  expect(run(1e20, 1e38, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e25, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e19, 5, 0.01)).toBeCloseTo(5, 4);
  expect(run(1e20, 1e19, 5, 7), 'a pixel left at 7 among rays at 5 is a dot').toBeCloseTo(5, 3);
  expect(run(1e20, 1e19, 7, 7)).toBe(7);
  expect(run(1e20, 1e19, 7.1, 7), 'a change too small to see').toBe(7);
  expect(run(1e25, 1e20, 0, 7)).toBeCloseTo(0, 4);
  expect(run(1e38, 1e20, 0, 7)).toBeCloseTo(0, 4);
  expect(run(1e38, 1e38, 5, 0)).toBeCloseTo(5, 4);
  expect(run(1e38, 1e38, 0, 7)).toBeCloseTo(0, 4);
  expect(run(1e38, 1e38, 1e-3, 0, 1e4), 'a star lights its own pixel alone').toBeLessThan(2e-3);
});

it.runIf(able).each([0, 1e25])('fills every skipped pixel throughout a sweep over depth %s m', beforeM => {
  let sparse: Float32Array = new Float32Array(SIDE * SIDE * WORDS);
  const flags = new Uint32Array(sparse.buffer), uniform = resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE);
  for (let i = 0; i < SIDE * SIDE; i++) {
    sparse[WORDS * i + 3] = beforeM || 1e38;
    flags[WORDS * i + 11] = beforeM ? HISTORY | 256 : 0;
  }
  for (let phase = 0; phase < 16; phase++) {
    const met = new Float32Array(sparse.length);
    for (let i = 0; i < SIDE * SIDE; i++) {
      if ((i % 4) + 4 * (Math.floor(i / SIDE) % 4) !== phase) continue;
      met.set([5, 3, 2, 1e20, 0.5, 0.6, 0.7], WORDS * i);
      new Uint32Array(met.buffer)[WORDS * i + 11] = TRACED | HISTORY;
    }
    sparse = trace(sparse, met);
    const out = drawNative(resolveCode(), [uniform, sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(3), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
    for (let i = 0; i < SIDE * SIDE; i++) {
      expect(out[WORDS * i], `phase ${phase}, pixel ${i}`).toBeCloseTo(5, 4);
      expect(out[WORDS * i + 4]).toBeCloseTo(0.5, 5);
    }
  }
});

it.runIf(able)('counts the traced rays that took all their steps or had no room for a light', () => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(sparse.buffer), CUT = 256, FULL = 512;
  for (let i = 0; i < SIDE * SIDE; i++) flags[WORDS * i + 11] = HISTORY | (i % 2 ? TRACED : 0) | (i >= 60 ? CUT : 0) | (i === 33 ? FULL : 0);
  const left = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE, 0), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(2), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 5);
  expect([...new Uint32Array(left.buffer)]).toEqual([2, 1]);
});

it.runIf(able)('tells how many rays took the last of their way at its mean, and where one was cut', () => {
  const sparse = new Float32Array(SIDE * SIDE * WORDS), flags = new Uint32Array(sparse.buffer), CUT = 256, BY_MEAN = 64, tailAt = 3;
  for (let i = 0; i < SIDE * SIDE; i++) flags[WORDS * i + 11] = HISTORY | TRACED | (i === 21 || i === 42 ? CUT : 0) | (i < 5 ? BY_MEAN : 0);
  const points = { pxInfoOffset: 0, ptSlotsOffset: 0, focalPx: 1 };
  const left = new Uint32Array(drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE, 0, points, tailAt), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(tailAt + TAIL_WORDS), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 1, 5).buffer);
  expect([left[0], left[tailAt + MEAN_RAYS_AT], left[tailAt + CUT_PIXEL_AT]]).toEqual([2, 5, 43]);
});

// the light of the rays, how much of it is their pixels' own, what was shown before, whether new matter stands there, and what an untraced pixel shows
it.runIf(able).each([
  [5, 0, undefined, true, 5], [5, .4, undefined, true, 3], [5, .4, 0, true, 3], [5, 0, 0, false, 5], [.01, 0, 5, true, .01], [.01, 0, 5, false, .01], [5, 1, .01, true, .01],
])('shows the light of the rays round an untraced pixel, or what stood there where they have none, never a hole: %d of which %d their own, after %d, new %s', (now, own, before, fresh, shown) => {
  const met = new Float32Array(SIDE * SIDE * WORDS), stood = new Float32Array(met.length), AGE = 256, traced = (i: number) => !(i % SIDE % 4) && !(Math.floor(i / SIDE) % 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    for (const [row, light, flags] of [[met, now, traced(i) ? TRACED | HISTORY : 0], [stood, before ?? 0, (before === undefined ? 0 : HISTORY) | (fresh ? 0 : AGE)]] as const) {
      row.set([light, light, light, 1e25, 1, 1, 1], WORDS * i);
      const words = new Uint32Array(row.buffer);
      words[WORDS * i + 7] = 9 | Math.round(255 * own) << 24;
      words[WORDS * i + 11] = flags;
    }
  }
  const sparse = trace(stood, met);
  const out = drawNative(resolveCode(), [resolveUniformWords(SIDE, SIDE, 4, false, 0, SIDE), sparse, new Float32Array(20), history(), new Float32Array(sparse.length), new Uint32Array(2), new Uint32Array(SIDE * SIDE)], [SIDE, SIDE], 2, 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    expect(out[WORDS * i]! / (traced(i) ? now : shown)).toBeCloseTo(1, 1.7);
    expect(new Uint32Array(out.buffer)[WORDS * i + 7]).toBe(9);
  }
});

// a standing eye asks its rays again, a sixteenth of the pixels a phase; `was` is the picture that stood there, `now` what the rays meet
describe.runIf(able).each([['a sweep of the whole picture', 256], ['a place where matter has come', 0]])('light finer than the step of the rays, in %s', (_, AGE) => {
  const WIDTH = 32, HEIGHT = 32, uniform = resolveUniformWords(WIDTH, HEIGHT, 4, false, 0, HEIGHT), none = { points: new Float32Array(20), counts: () => new Uint32Array(3), tiles: new Uint32Array(WIDTH * HEIGHT) };
  const each = (see: (x: number, y: number) => void) => { for (let y = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++) see(x, y); };
  type Light = (x: number, y: number) => number;
  const swept = (was: Light, now: Light, see: (picture: Light, own: (x: number, y: number) => boolean, phase: number) => void) => {
    const lay = (row: Float32Array, light: number, x: number, y: number, flags: number) => { row.set([light, light, light, 1e20, 1, 1, 1], WORDS * (y * WIDTH + x)); new Uint32Array(row.buffer)[WORDS * (y * WIDTH + x) + 11] = flags; };
    let sparse: Float32Array = new Float32Array(WIDTH * HEIGHT * WORDS);
    const own = (x: number, y: number) => (new Uint32Array(sparse.buffer)[WORDS * (y * WIDTH + x) + 11]! & TRACED) !== 0;
    each((x, y) => lay(sparse, was(x, y), x, y, HISTORY | AGE));
    for (let phase = 0; phase < 16; phase++) {
      const met = new Float32Array(sparse.length);
      each((x, y) => { if (x % 4 + 4 * (y % 4) === phase * 5 % 16) lay(met, now(x, y), x, y, TRACED | HISTORY); });
      sparse = trace(sparse, met);
      const out = drawNative(resolveCode(), [uniform, sparse, none.points, new Float32Array(WIDTH * HEIGHT * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length), none.counts(), none.tiles], [WIDTH, HEIGHT], 2, 4);
      see((x, y) => out[WORDS * (y * WIDTH + x)]!, own, phase);
    }
  };
  const threads: Readonly<Record<string, (x: number, y: number) => boolean>> = { upright: x => x === 13, level: (_, y) => y === 18, aslant: (x, y) => x === y };

  it.each(Object.entries(threads))('keeps a thread one pixel wide to the bit where nothing has changed: %s', (_, on) => {
    const light: Light = (x, y) => on(x, y) ? 7 : 5;
    swept(light, light, (picture, _own, phase) => each((x, y) => expect(picture(x, y), `phase ${phase}, ${x}, ${y}`).toBe(light(x, y))));
  });

  it.each(Object.entries(threads))('brightens a thread with the ground beside it: %s', (_, on) => {
    const light: Light = (x, y) => on(x, y) ? 7 : 5;
    swept(light, (x, y) => 2 * light(x, y), (picture, _own, phase) => each((x, y) => expect(picture(x, y) / (2 * light(x, y)), `phase ${phase}, ${x}, ${y}`).toBeCloseTo(1, 2)));
  });

  it('leaves a small star between the rays of a sky that has not changed, until its own ray comes', () => {
    const at = { x: 14, y: 17 }, star: Light = (x, y) => x === at.x && y === at.y ? 700 : 5;
    swept(star, star, (picture, _own, phase) => each((x, y) => expect(picture(x, y), `phase ${phase}, ${x}, ${y}`).toBe(star(x, y))));
    swept(star, () => 5, (picture, own, phase) => each((x, y) => expect(picture(x, y), `gone, phase ${phase}, ${x}, ${y}`).toBeCloseTo(own(x, y) ? 5 : star(x, y), 3)));
  });
});

const WIDE = 192, HIGH = 128;
const shapes: Readonly<Record<string, (x: number, y: number) => number>> = {
  'a ramp': (x, y) => 1 + .02 * x + .01 * y,
  'a soft disc': (x, y) => .02 + 3 * Math.exp(-((x - 90) ** 2 + (y - 60) ** 2) / (2 * 22 ** 2)),
  'a soft disc on black': (x, y) => 3 * Math.exp(-((x - 90) ** 2 + (y - 60) ** 2) / (2 * 26 ** 2)),
};
const steepest = (light: (x: number, y: number) => number) => {
  let most = 0;
  for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) for (const [u, v] of [[x + 1, y], [x, y + 1]] as const) if (u < WIDE && v < HIGH) most = Math.max(most, Math.abs(light(u, v) - light(x, y)));
  return most;
};
describe.runIf(able).each(Object.entries(shapes))('between its rays the picture of %s', (_, light) => {
  const shown = (traced: (x: number, y: number) => boolean) => {
    const sparse = new Float32Array(WIDE * HIGH * WORDS), words = new Uint32Array(sparse.buffer);
    for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
      const at = WORDS * (y * WIDE + x), l = traced(x, y) ? light(x, y) : 0;
      sparse.set([l, l, l, traced(x, y) && l > .1 ? 1e20 : 1e38, 1, 1, 1], at);
      words[at + 11] = traced(x, y) ? TRACED | HISTORY : 0;
    }
    const out = drawNative(resolveCode(), [resolveUniformWords(WIDE, HIGH, 16, false, 0, HIGH), sparse, new Float32Array(20), new Float32Array(WIDE * HIGH * HISTORY_PIXEL_BYTES / 4), new Float32Array(sparse.length), new Uint32Array(3), new Uint32Array(WIDE * HIGH)], [WIDE, HIGH], 2, 4);
    return (x: number, y: number) => out[WORDS * (y * WIDE + x)]!;
  };
  const on = (step: number) => (x: number, y: number) => x % step === (step > 4 ? 4 : 0) && y % step === (step > 4 ? 4 : 0);

  it.each([16, 8, 4, 2])('has no block at step %d', step => {
    const picture = shown(on(step));
    expect(steepest(picture)).toBeLessThanOrEqual(2 * steepest(light));
    let away = 0;
    for (let y = 8; y < HIGH - 8; y++) for (let x = 8; x < WIDE - 8; x++) away = Math.max(away, Math.abs(picture(x, y) - light(x, y)));
    expect(away).toBeLessThan(.13 * light(90, 60));
  });

  it('has no seam where one part has come further than another', () => {
    for (const [coarse, fine] of [[16, 8], [8, 4], [4, 2], [4, 1]] as const)
      expect(steepest(shown((x, y) => on(coarse)(x, y) || x < 96 && (fine === 1 || on(fine)(x, y)))), `${coarse} beside ${fine}`).toBeLessThanOrEqual(3.1 * steepest(light));
  });
});
