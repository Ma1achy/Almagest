import { expect, it, vi } from 'vitest';
import { CELLS, direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { groundColour } from '../../../../../src/engine/render/debug-picture/cells';
import { seenRange } from '../../../../../src/session/field/scale';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { TEXEL_PX } from '../../../../../src/engine/run/level/texels';
import { patchOf, reads, type GroundView } from '../../../../../src/kinds/land/planet/land/ground/ask';
import type { PageMaker } from '../../../../../src/kinds/land/planet/land/page/maker';
import { heatColour } from '../../../../../src/engine/render/level/system';
import { simulateDeadlines } from '../../run/jobs/turn';
import { FlatGround, SIDE, type Patch } from '../../../../../src/session/things/ground';

const flat: PageMaker<Patch> = {
  ask: (_job, done) => done({
    heightM: new Float64Array((SIDE + 1) ** 2), lowM: 0, highM: 0,
    shares: new Float32Array(), waters: new Float32Array(), names: [], warmthK: undefined, rainMYear: undefined,
  }, 0),
  stop() {},
};

it('gives the ground at the feet as much as the horizon when there are not patches for all', () => {
  const levels = new Map<number, number>();
  const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, 6.4e6, () => {}, flat);
  const view: GroundView = { eye: [0, 0, 6400.002], axes: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]], focalPx: 4000, widthPx: 7680, heightPx: 4320 };
  for (let i = 0; i < 4000; i++) {
    levels.clear();
    ground.draw(new FlatScene(), 0, view, { add: (_frame, _points, level) => { levels.set(level, (levels.get(level) ?? 0) + 1); } });
    if (!ground.late) break;
  }
  const finest = Math.max(...levels.keys());
  expect(ground.late).toBe(0);
  expect(ground.count).toBeLessThanOrEqual(2304);
  expect(ground.count).toBeGreaterThan(1000);
  expect(2 * ground.radiusM / 2 ** finest).toBeLessThan(8);
  ground.close();
});

it('keeps a face whose corner just reaches the horizon along the sphere', () => {
  const face = { ...patchOf(1, 4, 0, 0, 0), low: 0, high: 0 };
  const distance = 1.01, horizon = Math.acos(1 / distance);
  const corner = Math.acos(1 / Math.sqrt(3));
  const visible = (angle: number) => {
    const across = distance * Math.sin(angle) / Math.SQRT2;
    return reads({ eye: [across, across, distance * Math.cos(angle)], axes: [[1,0,0], [0,-1,0], [0,0,-1]],
      focalPx: 4000, widthPx: 7680, heightPx: 4320 }, 1, 0, TEXEL_PX, face, 1 / 64);
  };
  expect(visible(corner + horizon - .001)).toBe(true);
  expect(visible(corner + horizon + .001)).toBe(false);
});

it('gives a cool sun and a hot one their own colours', () => {
  const channels = (c: number) => [c & 255, c >> 8 & 255, c >> 16 & 255] as const;
  const red = channels(heatColour(3000)), white = channels(heatColour(6500)), blue = channels(heatColour(20000));
  expect(red[0]).toBe(255);
  expect(red[2]).toBeLessThan(red[1]);
  expect(red[1]).toBeLessThan(230);
  for (const x of white) expect(x).toBeGreaterThan(253);
  expect(blue[2]).toBe(255);
  expect(blue[0]).toBeLessThan(blue[1]);
});

it('reads the visible field at the corners of the supplied grid', () => {
  const squares = Float64Array.of(1, 0, 0, 1);
  const values = Float64Array.of(10, 20, 30, 40, 50, 60, 70, 80, 90);
  const tile = { side: 3, squares, values };
  expect(seenRange([tile])).toEqual([10, 50]);
});

it('takes the colours of a field from the ground in the picture alone, and a finer level moves them little', () => {
  const R = 6.4e6, high = (d: readonly number[]) => Math.min(Math.abs(d[0]!) * R, 5e4) * .1 * Math.sign(d[0]!);
  const maker: PageMaker<Patch> = { stop() {}, ask: ({ face, level, i, j }, done) => {
    const heightM = new Float64Array(25);
    for (let y = 0, n = 0; y < 5; y++) for (let x = 0; x < 5; x++, n++) heightM[n] = high(direction(face, nodeAt(level, i * CELLS + x * CELLS / 4), nodeAt(level, j * CELLS + y * CELLS / 4)));
    done({ heightM, lowM: Math.min(...heightM), highM: Math.max(...heightM), shares: new Float32Array(25), names: [''], waters: new Float32Array(), warmthK: undefined, rainMYear: undefined }, 0);
  } };
  const ground = new FlatGround({} as never, R, () => {}, maker), ranges: number[][] = [];
  for (const upM of [500, 470, 440, 410, 380, 350, 320, 290, 260]) {
    const view: GroundView = { eye: [0, 0, R / 1e3 + upM / 1e3], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 1000, widthPx: 1920, heightPx: 1080 };
    let tiles: { side: number; squares: Float64Array; values: Float64Array }[] = [];
    for (let n = 0; n < 200; n++) {
      tiles = [];
      ground.draw(new FlatScene(), 0, view, { add: (_f, _p, _l, page, squares) => { tiles.push({ side: SIDE + 1, squares, values: page.heightM }); } });
      if (!ground.late) break;
    }
    expect(ground.late).toBe(0); const [low, most] = seenRange(tiles)!; ranges.push([low / upM, most / upM]);
  }
  for (const [low, most] of ranges) { expect(-low!).toBeLessThan(.107);
  expect(-low!).toBeGreaterThan(.09);
  expect(most).toBeLessThan(.088);
  expect(most).toBeGreaterThan(.074); }
  ground.close();
  for (let level = 0; level < 25; level++) expect(groundColour(level)).not.toBe(groundColour(level + 1));
});

it('lets the patch above stand where one fails, makes all others, and never stops trying', () => {
  vi.useFakeTimers();
  const deadlines = simulateDeadlines();
  try {
    let broken = true, tries = 0, woken = 0;
    const maker: PageMaker<Patch> = { ...flat, ask: (job, done, failed) => {
      const bad = job.level === 3 && job.i === 4 && job.j === 4 && job.face === 4;
      if (bad) tries++;
      if (bad && broken) failed('no answer'); else flat.ask(job, done, failed);
    } };
    const ground = new FlatGround({ seed: 1, gravity: 9.8, oldestGyr: 4 }, 6.4e6, pages => { if (!pages) woken++; }, maker);
    const view: GroundView = { eye: [0, 0, 7000], axes: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], focalPx: 800, widthPx: 1500, heightPx: 900 };
    const look = () => { for (let i = 0; i < 60; i++) { ground.draw(new FlatScene(), 0, view); ground.end(); } };
    look();
    expect(tries).toBe(1); expect(ground.count).toBeGreaterThan(20); expect(ground.faults).toEqual([]);
    const lacking = ground.select(view).filter(patch => patch.slot < 0).map(patch => patch.name);
    expect(lacking.length).toBe(ground.late);
    expect(lacking.every(({ face, level, i, j }) => face === 4 && level >= 3 && i >> level - 3 === 4 && j >> level - 3 === 4), 'only the page that fails and those on it').toBe(true);
    for (const [s, sofar] of [[1, 2], [2, 3], [4, 4], [8, 5], [16, 6], [30, 7], [30, 8]] as const) {
      vi.advanceTimersByTime(s * 1000 + 1);
      expect(woken).toBe(tries);
      look();
      expect(tries).toBe(sofar);
    }
    expect(ground.faults).toEqual(['ground 4/3/4/4: no answer (8 times, tried again)']);
    broken = false;
    vi.advanceTimersByTime(30001); look(); look();
    expect(ground.late).toBe(0); expect(ground.faults).toEqual([]);
    ground.close();
  } finally { deadlines.mockRestore(); vi.useRealTimers(); }
});
