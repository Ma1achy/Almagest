import { expect, it } from 'vitest';
import { able } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';
import { GalaxyCells } from '../../../../../../src/engine/render/volume/galaxies/cells';
import { marchedParts } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { CloudChoice } from '../../../../../../src/engine/render/volume/nebulae/dark-clouds';
import { nebulaBlock } from '../../../../../../src/engine/render/volume/nebulae/rows';
import { TreeOnChip } from '../../../../../../src/engine/render/volume/tree/chip';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { childrenOf } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/children';
import { families } from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/families';
import { NONE } from '../../../../../../src/universe/common';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import type { Vector3 } from '../../../../../../src/core/math/vec';
import { draw, litGalaxy, openGalaxy } from './run';

const address = '10/273/448/247/0';

it.runIf(able)('draws the dark clouds that a galaxy lists, where they stand, and takes their gas out of the map', async () => {
  const laws = valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address, moment: 0n })), ctx = marchedParts(laws.structure)[0]!;
  const children = valueOf(childrenOf(address, families(laws, 0n))), plain = litGalaxy(openGalaxy(ctx, 256), 4), frame = sceneFrame(ctx.units.kpcPerUnit), { unitPc } = frame;
  const near = children.filter(({ form, massMsun = 0 }) => form === 'dark-cloud' && massMsun > 1e5).sort((a, b) => Math.abs(Math.hypot(...a.atPc) - 6000) - Math.abs(Math.hypot(...b.atPc) - 6000))[0]!;
  const middle = near.atPc.map(x => x / unitPc) as Vector3, eye: Vector3 = [middle[0], middle[1], middle[2] + 6 * near.radiusPc / unitPc], fov = 50, focalPx = 300 / Math.tan(fov * Math.PI / 360);
  const clouds = new CloudChoice().of(children, { eyePc: eye.map(x => x * unitPc) as Vector3, focalPx, clumpedMsun: plain.matter.clumpedMsun, galaxyFrame: frame, frame })!;
  expect(clouds.count).toBeGreaterThan(20);
  expect(Math.min(...clouds.keeps)).toBeGreaterThan(0);
  const cells = new GalaxyCells(plain.matter.peaks);
  cells.hold({ key: 'clouds', count: clouds.count, rows: clouds.spheres });
  const block = nebulaBlock('x', 0, { key: 'x', list: [], clouds }, { key: 'c', revision: 0, data: plain.colour }, 1, { first: () => undefined, sheet: () => undefined });
  const clouded = { ...plain, cells, chip: new TreeOnChip(plain.tree.tree, 0, cells, 'clouds'), nebulae: [block.data], clouded: true };
  const shot = { eye, at: middle, fov, up: [0, 1, 0] as Vector3, cone: 1 / focalPx * 600 / 90 }, before = draw(plain, shot, 144, 90), after = draw(clouded, shot, 144, 90);
  const depth = (rows: Float32Array, x: number, y: number) => rows[16 * (y * 144 + x) + 7]!, all = (rows: Float32Array) => { let sum = 0; for (let i = 0; i < 144 * 90; i++) sum += rows[16 * i + 7]!; return sum; };
  expect(depth(after.rows, 72, 45)).toBeGreaterThan(depth(before.rows, 72, 45) + 1);
  expect(all(after.rows) / all(before.rows)).toBeGreaterThan(.7);
  expect(all(after.rows) / all(before.rows)).toBeLessThan(1.6);
}, 600000);
