import { expect, it } from 'vitest';
import { STRANGE_WORLDS } from '../../../../../../src/makers/cosmos/strange/catalogue';
import { surfaceMinerals } from '../../../../../../src/makers/land/planet-sites/land/ground/minerals';
import { groundRows, groundWords } from '../../../../../../src/engine/render/matter/surface/ground-rows';
import { substance } from '../../../../../../src/core/physics/matter/substances';
import { BANDS, MARS } from '../land/ground/matter';
import { patchFrom } from '../land/ground/under';
import { groundSamples } from '../../../../../../src/kinds/land/planet/land/page/samples';
import { patchMesh } from '../../../../../../src/session/things/ground';
import { datumOf, datumRadiusM } from '../../../../../../src/makers/land/planet-sites/land/ground/datum';
import { direction } from '../../../../../../src/core/math/geometry/cube';

it('packs the actual minerals of the exposed beds and frosts', () => {
  const names = ['sulphur', 'graphite', 'salt', 'gypsum', 'galena', 'obsidian', 'kamacite'];
  const rows = groundRows(names, MARS);
  names.forEach((name, i) => expect(rows[i]?.sub[0]).toBe(substance(name)));
  expect(groundWords(names, MARS, BANDS).length).toBeGreaterThan(0);
  const frost = STRANGE_WORLDS.find(w => w.surface.metalFrostCondenseK > 0)!;
  expect(surfaceMinerals(frost)?.frost?.aboveM).toBeCloseTo(4024.39, 2);
});


it('condenses lead sulphide only above the local frost line even on an oblate body', () => {
  const datum = datumOf(STRANGE_WORLDS.find(w => w.shape.kind === 'oblate')!.shape)!;
  const radiusM = datum.shape.meanRadiusM;
  const minerals = surfaceMinerals(STRANGE_WORLDS.find(w => w.surface.metalFrostCondenseK > 0)!)!;
  const land = { seed: 10, gravity: 9, oldestGyr: 3, datum, minerals };
  const tile = { ball: 1, face: 0, level: 0, i: 0, j: 0 };
  const page = patchFrom((face, _, x, y) => datumRadiusM(datum, direction(face, x, y)) - radiusM + (x < 0 ? 0 : 5000), tile);
  const samples = groundSamples(land, radiusM, tile, page, patchMesh(radiusM, tile, page));
  expect(samples.names).toEqual(['basalt', 'galena']);
  expect(samples.shares.slice(0, 2)).toEqual(new Float32Array([1, 0]));
  expect(samples.shares.slice(-2)).toEqual(new Float32Array([0, 1]));
});
