import { expect, it } from 'vitest';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { proceduralParamsFromRecord, recordFromCensusGalaxy } from '../../../../src/makers/cosmos/galaxy/laws/records';
import { KINDS, galaxy, mayFormBar } from '../../../../src/universe/census/galaxy';
import { pathOf } from '../../../../src/universe/census/population';
import { coldGasShare } from '../../../../src/universe/census/gas';
import { buildGalaxyStructureContext } from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { gasAndBirths } from '../../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { galaxyMixture } from '../../../../src/engine/render/volume/galaxies/mixture';

it('carries the census into the drawing inputs for 225 galaxies across all nine kinds', { timeout: 90_000 }, () => {
  const cosmos = defaultCosmology();
  const coverage = new Map(KINDS.map(kind => [kind, 0]));
  const errors: string[] = [];
  for (let i = 0; i < 10000; i++) {
    const z = [0, 0.4, 1, 2, 4][i % 5]!;
    const halo = 10 ** (9.7 + (i % 39) / 10);
    const name = { hi: 1, lo: i }, row = galaxy({ name, path: pathOf(name, halo, z), t: cosmos.ageGyr(z) });
    if (row.bar > 0) expect(mayFormBar(name, row.t)).toBe(true);
    if (coverage.get(row.kind) === 25) continue;
    coverage.set(row.kind, 1 + coverage.get(row.kind)!);
    const drawing = buildGalaxyStructureContext(proceduralParamsFromRecord(recordFromCensusGalaxy(row, i + 1, 'test', 0n)), false, true);
    const mixture = galaxyMixture(drawing);
    const phases = gasAndBirths(drawing.params);
    if (drawing.armsEff !== row.arms || row.kind === 'lenticular' && drawing.arms.some(arm => arm.amp > 0)) errors.push(`${i} ${row.kind}: arms`);
    if (Math.abs(Math.atan(drawing.tanPitch) * 180 / Math.PI - row.pitch) > 1e-8) errors.push(`${i} ${row.kind}: pitch`);
    if (drawing.params.bar !== row.bar) errors.push(`${i} ${row.kind}: bar`);
    if (Math.abs(phases.births - row.sfr) > row.sfr * 1e-8) errors.push(`${i} ${row.kind}: formation`);
    if (Math.abs(phases.gas - coldGasShare(row.stars, row.hi + row.h2)) > 1e-8) errors.push(`${i} ${row.kind}: gas ${phases.gas} vs ${coldGasShare(row.stars, row.hi + row.h2)}`);
    expect(mixture.stars.every(part => Number.isFinite(part.light))).toBe(true);
    if ([...coverage.values()].every(count => count === 25)) break;
  }
  expect([...coverage.values()]).toEqual(KINDS.map(() => 25));
  expect(errors.slice(0, 12), `${errors.length} census mismatches`).toEqual([]);
});

it('screens stellar mass before building drawing details while keeping an accepted census row identical', () => {
  const cosmos = defaultCosmology(), name = { hi: 1, lo: 12 };
  const ask = { name, path: pathOf(name, 1e12, 0), t: cosmos.ageGyr(0) };
  const row = galaxy(ask);
  expect(galaxy(ask, stars => stars > 2 * row.stars)).toBeUndefined();
  expect(galaxy(ask, stars => stars === row.stars)).toEqual(row);
});
