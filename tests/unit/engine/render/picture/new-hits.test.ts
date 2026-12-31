import { expect, it } from 'vitest';
import { able, drawNative } from '../../../helpers/native';
import { createSurfaceHitGrid, writeSurfaceHit } from '../../../../../src/engine/render/picture/contract';
import { HISTORY_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { meanCode, newHitsCode, reprojectCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { meanUniformWords } from '../../../../../src/engine/render/picture/within-pixel/words';

type Row = [number, number, number];
interface Thing { readonly atM: number; readonly light: Row; readonly id: number; readonly through?: Row }
const W = 48, H = 32, WORDS = 12, TRACED = 2, KNOWN = 4, none: Row = [0, 0, 0], open: Row = [1, 1, 1];
const ground: Thing = { atM: 11, light: [5.94, 5.43, 2.95], id: 1 }, herb: Thing = { atM: 3.763, light: [7.63, 7.44, .716], id: 2 };
// source: OURS, an even haze that takes a thousandth of the light a metre and sends some of its own
const HAZE = 1e-3, hazeLight: Row = [2, 3, 5];
const airTo = (atM: number) => { const T = Math.exp(-HAZE * atM); return { light: hazeLight.map(l => l * (1 - T)) as Row, T: [T, T, T] as Row }; };
const inHerb = (x: number, y: number) => x >= 20 && x < 28 && y >= 10 && y < 26;
type Scene = (x: number, y: number) => Thing | undefined;

function hitsOf(scene: Scene) {
  const grid = createSurfaceHitGrid(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const thing = scene(x, y);
    if (thing) writeSurfaceHit(grid, x, y, { distanceM: thing.atM, emitterId: thing.id, normal: [0, 0, 1], emittedWm2Sr: none, reflectedWm2Sr: thing.light, transmission: thing.through ?? none, motionPx: [0, 0] });
  }
  return grid.data;
}
const uniform = () => resolveUniformWords(W, H, 1, true, 0, H), sky: Row = [.2, .4, .8];

function whole(scene: Scene) {
  const sparse = new Float32Array(W * H * WORDS), words = new Uint32Array(sparse.buffer), history = new Float32Array(W * H * HISTORY_PIXEL_BYTES / 4), hits = hitsOf(scene);
  for (let i = 0; i < W * H; i++) {
    const thing = scene(i % W, Math.floor(i / W)), { light, T } = airTo(thing?.atM ?? 1e4);
    sparse.set([...thing ? light : light.map((l, k) => l + T[k]! * sky[k]!), thing?.atM ?? 1e38, ...thing ? T : none], WORDS * i);
    words[WORDS * i + 11] = TRACED | KNOWN;
  }
  const inputs = () => [uniform(), sparse, hits, history.slice(), new Float32Array(sparse.length), new Uint32Array(64), new Uint32Array(W * H)];
  return { sparse, history: drawNative(resolveCode(), inputs(), [W, H], 1, 3), finished: drawNative(resolveCode(), inputs(), [W, H], 1, 4) };
}

const code = () => { const all = newHitsCode(); return all.slice(0, all.indexOf('@compute')) + all.slice(all.indexOf('fn res_points')); };
function next(from: ReturnType<typeof whole>, scene: Scene) {
  const screen = new Uint32Array(1 + W * H).fill(0xff808080); screen[0] = W;
  const inputs = () => [resolveUniformWords(W, H, 1, true, 0, H, 0, undefined, 0, 2), from.sparse, hitsOf(scene), from.history, from.finished.slice(), new Uint32Array(64), new Uint32Array(W * H), screen];
  const before = new Uint32Array(drawNative(code(), inputs(), [W, H], 1, 7).buffer);
  return { finished: drawNative(code(), inputs(), [W, H], 1, 4), fades: (x: number, y: number) => before[1 + y * W + x]! >>> 24 === 255 };
}
const light = (picture: Float32Array, x: number, y: number) => [...picture.subarray(WORDS * (y * W + x), WORDS * (y * W + x) + 3)];
const meadow: Scene = () => ground, withHerb: Scene = (x, y) => inHerb(x, y) ? herb : ground;

function agrees(now: ReturnType<typeof next>, old: ReturnType<typeof whole>, scene: Scene, share: number) {
  const right = whole(scene).finished;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!inHerb(x, y)) { expect(light(now.finished, x, y)).toEqual(light(old.finished, x, y)); expect(now.fades(x, y)).toBe(true); continue; }
    light(right, x, y).forEach((want, k) => expect(Math.abs(light(now.finished, x, y)[k]! / want - 1), `pixel ${x} ${y}, ${k}`).toBeLessThan(share));
    expect(now.fades(x, y)).toBe(false);
  }
}

it.runIf(able)('shows a thing that comes before an old ground in its own light in the very next frame, without a ray', () => {
  const old = whole(meadow);
  agrees(next(old, withHerb), old, withHerb, 1e-3);
});

it.runIf(able)('shows the ground behind a thing that leaves in the very next frame, and the sky behind one before the sky', () => {
  const old = whole(withHerb);
  agrees(next(old, meadow), old, meadow, 1e-3);
  const before: Scene = (x, y) => inHerb(x, y) ? herb : undefined, bare = whole(before);
  agrees(next(bare, () => undefined), bare, () => undefined, 1e-3);
});

it.runIf(able)('shows another light on the same thing at once, and leaves what has not changed the same to the bit', () => {
  const old = whole(withHerb), shaded: Scene = (x, y) => inHerb(x, y) ? { ...herb, light: [.7, .7, .1] } : ground;
  agrees(next(old, shaded), old, shaded, 1e-3);
  expect(next(old, withHerb).finished).toEqual(old.finished);
});

it.runIf(able)('shows water that comes over the ground by its own light, and none of the ground\'s', () => {
  const old = whole(meadow), sea: Scene = (x, y) => inHerb(x, y) ? { atM: 10, light: [1, 2, 4], id: 3, through: open.map(() => .9) as Row } : ground;
  const seen = light(next(old, sea).finished, 24, 16), { light: air, T } = airTo(10);
  [1, 2, 4].forEach((own, k) => expect(seen[k]).toBeCloseTo(air[k]! + T[k]! * own, 3));
});


function drawnWithoutRays(from: ReturnType<typeof whole>, scene: Scene, movedM?: number) {
  const all = reprojectCode(), cut = all.lastIndexOf('@compute'), hits = hitsOf(scene), axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [Row, Row, Row], moves = movedM !== undefined;
  const words = reprojectUniformWords(W, H, moves, false, 40, 40, 0, true, ...axes, [movedM ?? 0, 0, 0], 0, H, moves ? undefined : []);
  const sparse = drawNative(moves ? all.slice(0, cut) : all.slice(0, all.indexOf('@compute')) + all.slice(cut), [words, from.history, hits, from.finished, from.sparse.slice()], [W, H], 1, 4);
  return drawNative(resolveCode(), [resolveUniformWords(W, H, 4, true, 0, H), sparse, hits, from.history.slice(), new Float32Array(sparse.length), new Uint32Array(64), new Uint32Array(W * H)], [W, H], 1, 4);
}

it.runIf(able)('shows what comes and what leaves in its own light before an eye that moves, before any ray', () => {
  for (const [then, now] of [[meadow, withHerb], [withHerb, meadow]] as const) {
    const seen = drawnWithoutRays(whole(then), now, .01), right = whole(now).finished;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light(right, x, y).forEach((want, k) => expect(Math.abs(light(seen, x, y)[k]! / want - 1), `pixel ${x} ${y}, ${k}`).toBeLessThan(1e-3));
  }
});

it.runIf(able)('makes no step where the end of a sweep shows the thing before its own ray has come', () => {
  const old = whole(meadow), held = next(old, withHerb).finished, swept = drawnWithoutRays(old, withHerb);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light(held, x, y).forEach((want, k) => expect(Math.abs(light(swept, x, y)[k]! / want - 1), `pixel ${x} ${y}, ${k}`).toBeLessThan(1e-3));
});

it.runIf(able)('shows the sky or the ground behind a thing that has left, and never the dark ray that ended on it, before its own ray has come', () => {
  for (const [before, now] of [[withHerb, meadow], [(x, y) => inHerb(x, y) ? herb : undefined, () => undefined]] as readonly (readonly [Scene, Scene])[]) {
    const seen = drawnWithoutRays(whole(before), now), right = whole(now).finished;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light(right, x, y).forEach((want, k) => expect(Math.abs(light(seen, x, y)[k]! / want - 1), `pixel ${x} ${y}, ${k}`).toBeLessThan(.01));
  }
});

it.runIf(able)('hands the mean of the pixel the same light in parts', () => {
  const old = whole(meadow), hits = hitsOf(withHerb), all = meanCode(), show = all.slice(0, all.indexOf('@compute')) + all.slice(all.lastIndexOf('@compute'));
  const parts = drawNative(code(), [resolveUniformWords(W, H, 1, true, 0, H, 0, undefined, 0, 3), old.sparse, hits, old.history, old.finished.slice(), new Uint32Array(64), new Uint32Array(W * H), new Uint32Array(1 + W * H)], [W, H], 1, 4);
  const pairs = () => new Uint32Array(2 * W * H), uniformOf = meanUniformWords(W, H, { rowStart: 0, rowCount: H }, { begins: false, takes: false, looks: 1, whitePerRef: 0 });
  const seen = drawNative(show, [uniformOf, parts, hits, new Uint32Array(4 * W * H), new Uint32Array(4 * W * H), pairs(), pairs(), new Uint32Array(260)], [W, H], 1, 1), once = next(old, withHerb).finished;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) light(once, x, y).forEach((want, k) => expect(Math.abs(light(seen, x, y)[k]! / want - 1), `pixel ${x} ${y}, ${k}`).toBeLessThan(1e-3));
});
