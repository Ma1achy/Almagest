import { beforeAll, describe, expect, it } from 'vitest';
import { CELLS, STORE } from '../../../../../../src/core/math/geometry/cube';
import { cross, dot, scale, sub, unit } from '../../../../../../src/core/math/vec';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';
import { BOUNDS_WORDS, pageRelief } from '../../../../../../src/engine/render/ground/relief';
import type { GroundPicture } from '../../../../../../src/engine/render/views/ground/picture.dev';
import { findCracks } from '../../../../../../src/engine/render/views/ground/cracks.dev';
import { findSeams, LIGHT_STEP } from '../../../../../../src/engine/render/views/ground/seams.dev';
import { DrawnGround } from '../../../../../../src/engine/render/views/ground/drawn.dev';
import { groundTruth } from '../../../../../../src/engine/render/views/ground/truth.dev';
import { SIDE } from '../../../../../../src/kinds/land/planet/land/ground/under';
import { able } from '../../../../helpers/native';
import { cast, groundOf, pageFrom, type Cast, type Stand } from './cast';

const R = 1e5, W = 320, H = 200;
const base = unit([.31, .23, 1] as Vec3), east = unit(cross([0, 1, 0], base)), north = cross(base, east);
const back = unit(sub(scale(base, .5), east)), right = unit(cross(base, back)), down = scale(cross(back, right), -1);
/** Waves at every width, each on ground fine enough to carry it. */
function heightM(way: Vec3, cellM: number) {
  const x = R * dot(way, east), y = R * dot(way, north);
  let sum = 0;
  for (let wideM = 2560; wideM >= 6 * cellM; wideM /= 2) sum += .02 * wideM * Math.sin((x * 3 + y * 2) * 1.7 / wideM + wideM) * Math.cos((y * 3 - x) * 1.9 / wideM);
  return sum;
}
const stand: Stand = { land: { seed: 1, gravity: 1, oldestGyr: 1 } as Stand['land'], radiusM: R, sun: unit(sub(scale(base, .6), east)),
  view: { eye: scale(base, (R + heightM(base, 1) + 400) / 1000), axes: [right, down, back], focalPx: 260, widthPx: W, heightPx: H } };

describe.runIf(able)('faults planted in the ground that the shader draws', () => {
  let made: ReturnType<typeof groundOf>, sound: Cast, most: number;
  const light = (seen: Cast) => ({ name: 'light', unit: 'share', values: seen.lit.map(x => Math.max(0, x)), shareOfMean: true as const, leastStep: LIGHT_STEP });
  /** The heights of one page changed, its bounds with them, and the picture drawn again. */
  function planted(change: (x: number, y: number, at: (x: number, y: number) => number) => number) {
    const { relief, soil } = made.scene, row = soil.words[most * soil.stride + soilRelief]! - 1, start = row * relief.stride, kept = relief.floats.slice(start, start + relief.stride);
    const at = (x: number, y: number) => kept[BOUNDS_WORDS + (y + 1) * STORE + x + 1]!, height = new Float32Array(2 * STORE * STORE);
    for (let y = -1; y < STORE - 1; y++) for (let x = -1; x < STORE - 1; x++) height[2 * ((y + 1) * STORE + x + 1)] = change(x, y, at);
    const next = pageRelief({ height }, SIDE, kept[3]!);
    relief.floats.set(next.subarray(0, BOUNDS_WORDS + STORE * STORE), start);
    const shell = most * soil.stride + soilShell, was = soil.floats.slice(shell, shell + 2);
    soil.floats.set([Math.min(was[0]!, next[0]!), Math.max(was[1]!, next[1]!)], shell);
    const picture = cast(made.scene, stand.view, stand.sun), seen = { ...picture, gapsPx: truthOf(picture).gaps().filter(({ gapPx }) => gapPx > .05) };
    relief.floats.set(kept, start);
    soil.floats.set(was, shell);
    return seen;
  }
  const truthOf = (seen: GroundPicture) => groundTruth(seen, new DrawnGround(made.scene.soil, made.scene.relief), { eyeM: scale(stand.view.eye, 1000), axes: stand.view.axes });
  let soilRelief = 0, soilShell = 0;
  beforeAll(async () => {
    ({ RELIEF_AT: soilRelief, SHELL_AT: soilShell } = await import('../../../../../../src/engine/render/matter/surface/soil'));
    made = groundOf(stand, job => pageFrom(heightM, R, job));
    sound = cast(made.scene, stand.view, stand.sun);
    const across = new Map<number, number>();
    // the page that shows most in the middle of the picture, so that its rims show too
    for (let y = H / 4; y < H * 3 / 4; y++) for (let x = W / 4; x < W * 3 / 4; x++) { const p = sound.page[y * W + x]!; if (p >= 0) across.set(p, (across.get(p) ?? 0) + 1); }
    most = [...across].sort((a, b) => b[1] - a[1])[0]![0];
  }, 300000);

  it('says nothing of sound ground', () => {
    const truth = truthOf(sound), cracks = findCracks(sound, truth.says), seams = findSeams(sound, [light(sound)]);
    expect(cracks.judged).toBeGreaterThan(W * H / 2);
    expect(cracks.found).toEqual([]);
    expect(seams.steps.height!.level.pairs).toBeGreaterThan(100);
    expect(cracks.crests).toBeGreaterThan(0);
    expect(Math.max(...truth.gaps().map(({ gapPx }) => gapPx))).toBeLessThan(.05);
    expect(seams.found.map(({ of, border, step, longPx }) => [of, border, step.toFixed(2), longPx].join(' '))).toEqual([]);
  });

  it('finds a gap one texel wide between two pages, and tells how wide it is', () => {
    const { level } = sound.pages[most]!, truth = truthOf(sound), texel = truth.gaps(1).find(({ slots }) => slots[0] === most)!;
    expect(texel.levels[0]).toBe(level);
    // the ground of the page as sent, but the picture as if its last column had never been drawn: the rays go on to what lies behind
    const column = sound.page.map((p, n) => p === most && sound.uv[2 * n]! > CELLS - 1 ? -1 : p), gone = [...column.keys()].filter(n => column[n] !== sound.page[n]);
    expect(gone.length).toBeGreaterThan(10);
    const seen = { ...sound, page: column }, { found } = findCracks(seen, truthOf(seen).says);
    expect(found.length).toBeGreaterThan(gone.length / 4);
    for (const { pixel, kind, widePx } of found) { expect(gone).toContain(pixel); expect(kind).toBe('sky'); expect(widePx).toBeLessThanOrEqual(2); }
  });

  it('finds sky seen through the ground', () => {
    const page = sound.page.slice(), x = W / 2, rows = Array.from({ length: 30 }, (_, k) => (H / 2 + k) * W + x);
    for (const n of rows) page[n] = -1;
    const seen = { ...sound, page }, { found } = findCracks(seen, truthOf(seen).says);
    expect(new Set(found.filter(({ kind }) => kind === 'sky').map(({ pixel }) => pixel))).toEqual(new Set(rows));
  });

  it('finds a page that is one level too coarse', () => {
    const seen = planted((x, y, at) => {
      const a = Math.min(CELLS - 1, 2 * Math.floor(x / 2)), b = Math.min(CELLS - 1, 2 * Math.floor(y / 2)), s = (x - a) / 2, t = (y - b) / 2, get = (u: number, v: number) => at(Math.min(CELLS + 2, u), Math.min(CELLS + 2, v));
      return (1 - t) * ((1 - s) * get(a, b) + s * get(a + 2, b)) + t * ((1 - s) * get(a, b + 2) + s * get(a + 2, b + 2));
    });
    expect(seen.gapsPx.filter(({ slots }) => slots.includes(most)).length).toBeGreaterThan(0);
    for (const { slots } of seen.gapsPx) expect(slots).toContain(most);
  });

  it('finds light that jumps by a twentieth at the rim of a page', () => {
    const channel = light(sound), values = channel.values.map((x, n) => sound.page[n] === most ? 1.05 * x : x);
    const { found } = findSeams(sound, [{ ...channel, values }]);
    expect(found.length).toBeGreaterThan(0);
    for (const { of, beside } of found) { expect(of).toBe('light'); expect(beside).toContain(most); }
  });
});
