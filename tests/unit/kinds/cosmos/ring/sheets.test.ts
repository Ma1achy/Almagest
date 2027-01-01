import { expect, it } from 'vitest';
import { scale, type Vector3 } from '../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import type { RingedSpace, RingSheet } from '../../../../../src/engine/render/volume/rings/gives';
import { RingBook } from '../../../../../src/kinds/cosmos/ring/book';
import { EDGE, edgeTable } from '../../../../../src/kinds/cosmos/ring/shade';
import { sheetHost, sheetPart } from '../../../../../src/kinds/cosmos/ring/sheets/part';
import { solidLook } from '../../../../../src/kinds/cosmos/ring/sheets/world';
import { STRANGE_WORLDS } from '../../../../../src/makers/cosmos/strange/catalogue';
import { datumOf } from '../../../../../src/makers/land/planet-sites/land/ground/datum';
import { sheetRows, type Rungs } from '../../../../../src/kinds/cosmos/ring/sheets/rows';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';
import { drawSplit } from '../../../engine/render/picture/split';

const R = 6.0268e7, W = 128, H = 128, K = 8, F = 64 * K / 2.6;
const saturn = { inner: 1.11 * R, outer: 2.35 * R, depth: 1.1, ice: .93, seed: 7, like: 'saturn' as const };
const uranus = { ...saturn, inner: 1.6 * R, outer: 2.02 * R, like: 'uranus' as const };

async function drawn(eye: Vector3, sun: Vector3, ring: typeof saturn | typeof uranus = saturn) {
  const { wm2PerNmgy } = valueOf(channelsOf(visibleBands)), sunny = wm2PerNmgy.map(x => Math.PI / x) as unknown as Vector3;
  const book = await RingBook.make(ring, R, { sines: [sun[2]], bands: visibleBands, kelvin: 5772 }, [1024, 1024]);
  const face = eye[2] * sun[2] > 0 ? 0 as const : 1 as const, block = (key: string, data: Float32Array): VolumeBlock => ({ key, revision: 1, data });
  const lit: Rungs[] = [{ rung: 18, each: 2, blocks: Array.from({ length: 8 }, (_, j) => block('look' + j, book.look(0, 0, face, 18 + 2 * j))) }];
  const table = edgeTable(), edge = block('edge', Float32Array.from({ length: 4 * EDGE }, (_, i) => i % 4 < 2 ? table[Math.min((i >> 2) + i % 4, EDGE - 1)]! : 0)), common = block('common', book.commons[0]!);
  const S = book.sheets[0]!.sheet, sheet: RingSheet = { address: 'ring', innerRadii: S.r0, outerRadii: S.r0 + S.tau.length * S.dr, 
    rows: { key: 'rows', revision: 1, ...sheetRows({ book, sheet: 0, inv: 1.1, haze: 1e-3, turnRad: 0, glow: [0, 0, 0], lamps: [{ way: sun, wideRad: 5e-4, wm2: sunny }], common, edge, lit }) } };
  const scene = new LightScene({ width: W, height: H, focalPx: F }, visibleBands, valueOf(channelsOf(visibleBands))), flat = new FlatScene();
  const space = flat.spaces[flat.space(childFrame(universeFrame(), { id: 'ringed', kind: 'body', unitPc: PC_PER_KM / 1000 }))]! as RingedSpace;
  space.rings = { radiusM: R, sheets: [sheet] };
  for (const held of [common, edge, ...lit[0]!.blocks]) flat.volumes.hold(held);
  valueOf(sheetHost().giveLight!({ scene: flat } as never, scene, valueOf(channelsOf(visibleBands))));
  const row = Float32Array.from(defaultViewRows(scene.view)), eyeM = scale(eye, K * R), side = Math.hypot(eye[0], eye[1]);
  row.set(eyeM); row.set([-eye[1] / side, eye[0] / side, 0], 8);
  row.set([eye[0] * eye[2] / side, eye[1] * eye[2] / side, -side], 12); row.set(eye, 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [sheetPart], runs: 1 });
  return { at: (x: number, y: number) => out.slice(12 * (y * W + x), 12 * (y * W + x) + 8), sheet: S };
}

it.runIf(able)('draws the rings of Saturn with their gaps, open in the middle, and dark where the planet stands before the star', async () => {
  const up = Math.sin(.6), eye: Vector3 = [0, -Math.cos(.6), up], { at } = await drawn(eye, [Math.cos(.4), 0, Math.sin(.4)]);
  const px = (r: number) => Math.round(64 + r * F / K), bright = (r: number) => at(px(r), 64)[1]!;
  expect(bright(.8)).toBe(0);
  expect(bright(1.8)).toBeGreaterThan(.09);
  expect(bright(-1.8)).toBeLessThan(.02 * bright(1.8));
  expect(bright(1.8)).toBeGreaterThan(3 * bright(1.35));
  expect(bright(2.5)).toBeLessThan(1e-3);
}, 90_000);

it.runIf(able)('keeps the thin leaning ring of Uranus whole all the way round', async () => {
  const { at } = await drawn([0, -.02, Math.sqrt(1 - .0004)], [.3, 0, Math.sqrt(.91)], uranus);
  const round = Array.from({ length: 180 }, (_, i) => {
    const turn = 2 * Math.PI * i / 180, along = Array.from({ length: 90 }, (_, j) => (1.94 + .001 * 1.3 * j) * F / K);
    return Math.max(...along.map(r => at(Math.floor(64 + r * Math.cos(turn)), Math.floor(64 + r * Math.sin(turn)))[1]!));
  });
  const middle = [...round].sort((a, b) => a - b)[90]!;
  expect(middle).toBeGreaterThan(0);
  expect(Math.min(...round)).toBeGreaterThan(.1 * middle);
}, 90_000);

it.runIf(able)('lets a ring thinner than a pixel run on from row to row without a step', async () => {
  const { at } = await drawn([0, -.02, Math.sqrt(1 - .0004)], [.3, 0, Math.sqrt(.91)], uranus);
  const middleRows = Array.from({ length: 41 }, (_, i) => {
    const x = 44 + i, rows = Array.from({ length: 12 }, (_, j) => 105 + j), light = rows.map(y => at(x, y)[1]!);
    const total = light.reduce((sum, one) => sum + one, 0);
    expect(total).toBeGreaterThan(0);
    return rows.reduce((sum, y, j) => sum + y * light[j]!, 0) / total;
  });
  const bends = middleRows.slice(1, -1).map((row, i) => Math.abs(middleRows[i]! + middleRows[i + 2]! - 2 * row));
  expect(Math.max(...bends)).toBeLessThan(.25);
}, 90_000);

it('shades the rings of a solid world by the figure it has', () => {
  const { shape } = STRANGE_WORLDS.find(({ id }) => id === 'fast-spinner')!, datum = datumOf(shape)!;
  expect(solidLook({ radiusM: shape.meanRadiusM, land: { datum } as never }).inv).toBeCloseTo(1 / (1 - datum.figure.flattening), 9);
  expect(solidLook({ radiusM: 1 }).inv).toBe(1);
});
