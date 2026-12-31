import { expect, it } from 'vitest';
import { scale, type Vector3 } from '../../../../../../src/core/math/vec';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../../src/engine/render/picture/pack';
import { composeCode } from '../../../../../../src/engine/render/picture/shader-code';
import { seen, tile } from '../../../../../../src/kinds/land/planet/giants/columns';
import { cloudsOfGiantShow } from '../../../../../../src/kinds/land/planet/giants/globe/near';
import { giantHost, giantPart } from '../../../../../../src/kinds/land/planet/giants/globe/part';
import { globeLight, globeMap, globeRows, globeShape } from '../../../../../../src/kinds/land/planet/giants/globe/rows';
import { KINDS } from '../../../../../../src/kinds/land/planet/giants/kinds';
import { channelsOf as sharesOf, columnsSoon, flatOf, mapOwn } from '../../../../../../src/kinds/land/planet/giants/look';
import { JUPITER } from '../../../../../../src/makers/land/planet-sites/living/record';
import { able } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import { drawSplit } from '../../../../engine/render/picture/split';

const R = 7.15e7, W = 128, H = 128, K = 6, F = 60 * Math.sqrt(K * K - 1), sun: Vector3 = [0.8, 0.6, 0];

async function drawn(eye: Vector3) {
  const map = valueOf(await mapOwn('jupiter', R)), channels = sharesOf(JUPITER, visibleBands, 5772), columns = valueOf(await columnsSoon()), finest = 3;
  const { data, firsts } = globeMap(map, finest), light = globeLight('jupiter', columns, channels), { wm2PerNmgy } = valueOf(channelsOf(visibleBands));
  const rows = globeRows(JUPITER, R, map, finest, firsts, visibleBands, 5772, [{ way: sun, wm2: wm2PerNmgy.map(x => Math.PI / x) as unknown as Vector3 }]);
  const scene = new LightScene({ width: W, height: H, focalPx: F }, visibleBands, valueOf(channelsOf(visibleBands))), flat = new FlatScene();
  const index = flat.space(childFrame(universeFrame(), { id: 'giant', kind: 'body', unitPc: PC_PER_KM / 1000 }));
  Object.assign(flat.spaces[index]!, { giants: [{ address: 'giant', shape: globeShape(JUPITER, R), map: 'map', light: 'light', pieces: [], rows: { key: 'rows', revision: 1, ...rows } }] });
  flat.volumes.hold({ key: 'map', revision: 1, data });
  flat.volumes.hold({ key: 'light', revision: 1, data: light });
  valueOf(giantHost().giveLight!({ scene: flat } as never, scene, valueOf(channelsOf(visibleBands))));
  const row = Float32Array.from(defaultViewRows(scene.view)), eyeM = scale(eye, K * R);
  row.set(eyeM); row.set([-eye[1], eye[0], 0], 8); row.set([0, 0, -1], 12); row.set(eye, 16);
  const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [giantPart], runs: 1 });
  return { out, map, columns, channels, at: (x: number, y: number) => [...out.slice(12 * (y * W + x), 12 * (y * W + x) + 3)] };
}

it.runIf(able)('draws Jupiter from the map and columns of the original, by its own law and flattened as it is', async () => {
  const { at, map, columns, channels } = await drawn([1, 0, 0]), lit = (x: number, y: number) => at(x, y)[1]! > 0;
  const across = Array.from({ length: W }, (_, x) => Number(lit(x, 63))).reduce((a, b) => a + b), tall = Array.from({ length: H }, (_, y) => Number(lit(80, y))).reduce((a, b) => a + b);
  expect(across).toBeGreaterThanOrEqual(110);
  expect(tall).toBeLessThan(121 * (1 - flatOf(JUPITER, R)) + 2);
  const level = map.levels[3]!, [wide] = level.size, texel = 4 * (Math.floor(level.size[1] / 2) * wide), raw = level.layers[0]!;
  const cloud = raw[texel]! / 255 * (KINDS.jupiter.depths.length - 1), dye = raw[texel + 1]! / 255 * (KINDS.jupiter.dyes.length - 1);
  const tiles = (phase: number, column: number) => tile(columns.jupiter!, channels, phase, column, KINDS.jupiter.gain);
  const law = seen(tiles, columns.jupiter!, cloud, dye, sun[0], 1, sun[0]);
  at(64, 64).forEach((x, c) => expect(x / law[c]!).toBeCloseTo(1, 0.7));
  const night = at(6, 64).reduce((a, b) => a + b);
  expect(night).toBeLessThan(0.02 * at(64, 64).reduce((a, b) => a + b));
}, 60_000);

it.runIf(able)('has no step between neighbouring pixels of the disc that its map does not have, also where its longitudes meet', async () => {
  const { at } = await drawn([1, 0, 0]);
  const steps = Array.from({ length: 60 }, (_, i) => Math.abs(at(45 + i, 64)[1]! / at(44 + i, 64)[1]! - 1));
  expect(Math.max(...steps)).toBeLessThan(0.12);
}, 60_000);

it('gives each word of its map as a number, and hands over to its clouds only close by', async () => {
  const map = valueOf(await mapOwn('jupiter', R));
  expect(globeMap(map, 2).data.some(Number.isNaN)).toBe(false);
  expect(cloudsOfGiantShow(R, 6.95e8, 1500)).toBe(false);
  expect(cloudsOfGiantShow(R, 1.05 * R, 1500)).toBe(true);
  expect(composeCode([giantPart], 'body')).toContain('fn gas_go');
});
