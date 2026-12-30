import { stoneBands } from '../../../../../src/makers/land/terrain/relief/detail/cover';
import { expect, it, vi } from 'vitest';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { makePage } from '../../../../../src/kinds/land/planet/land/page';
import { groundSamples } from '../../../../../src/kinds/land/planet/land/page/samples';
import { patchMesh } from '../../../../../src/session/things/ground';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground-rows';
import { HEADER, nodeFields } from '../../../../../src/engine/render/matter/surface/soil';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { groundDraws, programName } from '../../../../../src/engine/render/ground/draws';
import { family } from '../../../../../src/engine/simulate/matter/families';
import { substance } from '../../../../../src/core/physics/matter/substances';

const place = { seed: 4, ageGyr: 3, gravity: 4, rainMm: 0, air: false };

it('carries the original plain’s variable stone cover into the stone pass without a cliff record', () => {
  const { seed, g, age, R } = WORLDS.mars;
  const land = { made: 'mars' as const, seed, gravity: g, oldestGyr: age };
  const tile = { face: 2, level: 17, i: 47612, j: 6427 };
  const page = makePage(world(land, R), tile.face, tile.level, tile.i, tile.j);
  const points = patchMesh(R, tile, page);
  const { names, rows } = groundSamples(land, R, tile, page, points);
  const cover = points.map((_, i) => nodeFields(rows!, i)[2]!);
  expect(Math.max(...cover)).toBeGreaterThan(Math.min(...cover));
  const { soil } = new FlatScene();
  const slot = soil.next();
  soil.words.set(rows!, slot + HEADER);
  const batch = { firstPage: 0, pages: 1, vertices: 96, address: 'a', ranges: [], names, frame: 0 };
  const sky = { radiusM: R, scaleM: 0, angles: 0, lamps: [], occluders: [] };
  const plans = groundDraws(soil, [{ batch, index: 0, age, rows: groundRows(names, place), sky }], new Set(), programName, vi.fn());
  expect([...plans.geometry.keys()]).toContain('Ground stones grains');
  expect([...plans.geometry.keys()].every(name => name.startsWith('Ground stones '))).toBe(true);
}, 30000);

it('uses the ice family for water ice while keeping its two spectra and the snow slot', () => {
  const rows = groundRows(['blue ice', 'old ice', 'dry ice'], place);
  for (const [index, name] of ['blue ice', 'old ice'].entries()) {
    const row = rows[index]!;
    expect(row.family).toBe(family('ice'));
    expect(row.sub[0]).toBe(substance(name));
    expect(row.sub[2]).toBe(substance('old snow'));
  }
  expect(rows[2]!.family).toBe(family('crystal'));
});

it('conserves the maker’s total cover across all four diameter bands', () => {
  for (let i = 0; i <= 100; i++) {
    const fraction = i / 100;
    const bands = stoneBands(fraction);
    expect(bands.every(v => v >= 0)).toBe(true);
    expect(bands.reduce((a, b) => a + b)).toBeCloseTo(fraction, 14);
  }
});
