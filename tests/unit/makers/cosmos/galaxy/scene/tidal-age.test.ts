import { expect, it } from 'vitest';
import { packHalf2, unpackHalf2 } from '../../../../../../src/core/memory/f16';
import { placeBaseCatalogue, type DeformationMap } from '../../../../../../src/makers/cosmos/galaxy/scene/deformation';
import { mapStellarPlace } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent, Word } from '../../../../../../src/makers/cosmos/galaxy/types';
import { SplatBufferWriter } from '../../../../../../src/makers/cosmos/galaxy/subsystems/writer';

it('ages placed disc light by its tidal release share', () => {
  const map: DeformationMap = {
    kind: 'tidal', tailAgeYr: 2e8, scale: 1,
    map(x, y, z, hot, out, positionOnly, role = 'gas') {
      out.x = [x + (role === 'star' ? 2 : 1), y, z];
      if (positionOnly) return;
      out.J.set([1, 0, 0, 0, 1, 0, 0, 0, 1]);
      out.tidal = hot ? 0 : x;
      out.unbound = out.tidal > .5;
    },
  };
  const writer = new SplatBufferWriter(3);
  const logAge = 8, logZ = -.25;
  for (const [x, component, part, expectedAgeYr] of [
    [0, SplatComponent.DISC, 4, 1e8],
    [.25, SplatComponent.DISC, 4, 2e8],
    [.75, SplatComponent.BULGE, 0, 1e8],
  ] as const) {
    const point = { x, y: 0, z: 0, big: 0, part, logAge, logZ };
    const placed = mapStellarPlace(map, point);
    expect(placed.x).toBe(1 + x);
    expect(placed.logAge).toBeCloseTo(Math.log10(expectedAgeYr), 12);
    writer.emit({ ...point, component, sx: .1, sy: .1, sz: .1,
      qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: 1, u0: logAge, u1: logZ,
      tauV0: 0, microDetail: 0, dustOrNeb: 0, clsId: 0, archetype: SplatArchetype.POINT_STAR, seedId: writer.count });
  }
  placeBaseCatalogue(writer.buf, writer.count, map);
  expect(writer.buf[RADIATIVE_SPLAT_3D_FLOATS + Word.pos]).toBe(2.25);
  const packed = writer.words[RADIATIVE_SPLAT_3D_FLOATS + Word.spec01]!;
  expect(packed).toBe(packHalf2(Math.log10(2e8), logZ));
  expect(unpackHalf2(writer.words[2 * RADIATIVE_SPLAT_3D_FLOATS + Word.spec01]!)).toEqual([logAge, logZ]);
});
