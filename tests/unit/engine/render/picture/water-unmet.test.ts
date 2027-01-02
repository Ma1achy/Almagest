import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { HISTORY_PIXEL_BYTES, reprojectUniformWords, resolveUniformWords } from '../../../../../src/engine/render/picture/pack';
import { newHitsCode, reprojectCode, resolveCode } from '../../../../../src/engine/render/picture/shader-code';
import { placeInPixel } from '../../../../../src/engine/render/picture/within-pixel/places';
import { able, drawNative } from '../../../helpers/native';
import { Looked } from './within-pixel/looked';

const SIDE = 8, COUNT = SIDE * SIDE, KEPT = HISTORY_PIXEL_BYTES / 4, WORDS = 12, HIT = 20;
const TRACED = 2, VALID = 4, OPAQUE = 16, CROSSING = 64, FILLED = 128, BED = 7, AIR = .5, BED_M = 1e7, SEA = 2;
const groups: [number, number, number] = [1, 1, 1], ONE = [1, 0, 0] as const, TWO = [0, 1, 0] as const, THREE = [0, 0, 1] as const, STILL = [0, 0, 0] as const;

// A bed that sends out light, and over it the mark of a triangle of water wherever there is a sea.
function hits(sea: (i: number) => boolean) {
  const rows = new Float32Array(COUNT * HIT);
  for (let i = 0; i < COUNT; i++) { rows[HIT * i] = BED_M; rows.fill(BED, HIT * i + 12, HIT * i + 15); rows[HIT * i + 19] = sea(i) ? -5 : 0; }
  return rows;
}
// The light of the air before the ground, as rays met it, or that of a sea.
function history(layer: (i: number) => number) {
  const rows = new Float32Array(COUNT * KEPT), words = new Uint32Array(rows.buffer);
  for (let i = 0; i < COUNT; i++) {
    const flags = layer(i), sea = (flags & CROSSING) !== 0;
    rows.set(sea ? [SEA, SEA, SEA, BED_M, 0, 0, 0] : [AIR, AIR, AIR, BED_M, .9, .9, .9], KEPT * i);
    words[KEPT * i + KEPT - 1] = flags | VALID;
  }
  return rows;
}
const uniform = (kept: boolean) => reprojectUniformWords(SIDE, SIDE, kept, false, 100, 100, 1, true, ONE, TWO, THREE, STILL);

function handedOn(entry: string, sea: (i: number) => boolean, kept = true) {
  const rays = new Float32Array(COUNT * WORDS), flags = new Uint32Array(rays.buffer);
  for (let i = 0; i < COUNT; i++) flags[WORDS * i + 11] = TRACED | VALID;
  new WgslExec(new WgslParser().parse(reprojectCode())).dispatchWorkgroups(entry, groups, { 0: { 0: { uniform: uniform(kept) }, 1: history(() => OPAQUE), 2: hits(sea), 3: new Float32Array(COUNT * WORDS), 4: rays } });
  return (i: number) => ({ light: rays[WORDS * i]!, bed: rays[WORDS * i + 4]! * BED, filled: (flags[WORDS * i + 11]! & FILLED) !== 0, traced: (flags[WORDS * i + 11]! & TRACED) !== 0 });
}

// source: MEASURED, the opening on the chip (2 January 2027): with a dark bed the whole Earth was black for a minute when its water came, because hardly any ray had met it
it('keeps before water that no ray has met what stood there, with the air before it', () => {
  const at = handedOn('renewPicture', i => i >= COUNT / 2);
  expect(at(COUNT - 1)).toMatchObject({ filled: true, traced: false });
  expect(at(COUNT - 1).light).toBeCloseTo(AIR);
  expect(at(COUNT - 1).bed).toBeCloseTo(.9 * BED);
  expect(at(0), 'ground stays as its ray left it').toMatchObject({ traced: true });
});

it.each([['a picture carried on', true], ['a first picture', false]])('shows no black water in %s', (_, kept) => {
  const at = handedOn('reprojectPicture', i => i >= COUNT / 2, kept);
  expect(at(COUNT - 1).bed).toBeCloseTo(kept ? .9 * BED : BED);
  expect(at(0).bed).toBeGreaterThan(.5 * BED);
});

it.each([['takes the light of the sea beside it', true, SEA], ['keeps what stood where no sea beside it has any light', false, AIR + .9 * BED]])('new water %s', (_, lit, light) => {
  const shown = new Float32Array(COUNT * WORDS), side = (i: number) => i % SIDE < 4 && lit;
  new WgslExec(new WgslParser().parse(newHitsCode())).dispatchWorkgroups('showNewHits', groups, { 0: {
    0: { uniform: resolveUniformWords(SIDE, SIDE, 4, true, 0, SIDE) }, 1: new Float32Array(COUNT * WORDS), 2: hits(() => true), 3: history(i => side(i) ? OPAQUE | CROSSING : OPAQUE), 4: shown, 5: new Uint32Array(16), 6: new Uint32Array(COUNT), 7: new Uint32Array(COUNT + 1),
  } });
  expect(shown[WORDS * 5]! / light).toBeCloseTo(1, 3);
});

const water = (i: number) => i >= COUNT / 2;
function handedTo(entry: string, kept: Float32Array) {
  const rays = new Float32Array(COUNT * WORDS);
  new WgslExec(new WgslParser().parse(reprojectCode())).dispatchWorkgroups(entry, groups, { 0: { 0: { uniform: uniform(true) }, 1: kept, 2: hits(water), 3: new Float32Array(COUNT * WORDS), 4: rays } });
  return rays;
}
const keptAfter = (rays: Float32Array, code = resolveCode()) => drawNative(code, [resolveUniformWords(SIDE, SIDE, 1, true, 0, SIDE, 0, { pxInfoOffset: 0, ptSlotsOffset: COUNT, focalPx: 100 }, 0, 1),
  rays, hits(water), new Float32Array(COUNT * KEPT), new Float32Array(COUNT * WORDS), new Uint32Array(3), new Uint32Array(COUNT + 8)], [SIDE, SIDE], 2, 3);

it.runIf(able).each(['reprojectPicture', 'renewPicture'])('takes the light it shows before unmet water for no history in the picture after, by %s', entry => {
  const rays = handedTo(entry, history(() => OPAQUE)), last = COUNT - 1;
  expect(rays[WORDS * last]!, 'the light it shows').toBeCloseTo(AIR);
  const isKnown = (code?: string) => {
    const next = handedTo('reprojectPicture', keptAfter(rays, code));
    return (new Uint32Array(next.buffer)[WORDS * last + 11]! & VALID) !== 0;
  };
  expect(isKnown(), 'it is shown again until a ray comes, and never taken for what a ray met').toBe(false);
  const unmarked = resolveCode().replace('kept | FLAG_FILLED)', '(kept & ~FLAG_FILLED) | FLAG_HISTORY_VALID)');
  expect(unmarked).not.toBe(resolveCode());
  expect(isKnown(unmarked), 'without the mark it would be').toBe(true);
});

it.runIf(able)('lets the light before unmet water into no mean of later pictures', () => {
  let unmet = true;
  const seen = () => ({ depthM: 50, light: 1, water: 5 }), looked = new Looked(SIDE, SIDE, () => unmet ? { light: .8, through: 1e-6 } : { light: .2, through: 0 }, 0, undefined, () => unmet), alone = new Looked(SIDE, SIDE, () => ({ light: .2, through: 0 }));
  for (let i = 0; i < 6; i++) looked.first(seen, placeInPixel(i), 0);
  unmet = false;
  const after = looked.first(seen, placeInPixel(6), 0), plain = alone.first(seen, placeInPixel(6), 0);
  expect(Math.max(...after.map((light, i) => Math.abs(light - plain[i]!)))).toBeLessThan(1e-4);
});
