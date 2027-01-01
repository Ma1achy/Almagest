import { describe, expect, it } from 'vitest';
import { findScenario, withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { settleDisc } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/diffuse-stellar';
import { stellarLight } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';
import { prepareGasMaps, rasterRows } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { birthplace, sceneDust } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import { birthSite } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/structure/births';
import { youngGroups } from '../../../../../../src/makers/cosmos/galaxy/physics/stars/young';
import type { ProceduralGalaxyParams } from '../../../../../../src/makers/cosmos/galaxy/types';

const SIDE = 64;

function pair(generator: 'accepted' | 'measured') {
  const now: ProceduralGalaxyParams = { ...withGenerator(findScenario('milky_way')!.params, generator), localIsm: 0, localBubble: 0, solarNeighbourhood: false };
  const turned: ProceduralGalaxyParams = { ...now, hand: 1, winding: now.winding === 1 ? -1 : 1, barAngleDeg: -now.barAngleDeg, warpAngleDeg: 180 - now.warpAngleDeg! };
  return [turned, now].map(p => buildGalaxyStructureContext(p, true));
}

describe.each(['accepted', 'measured'] as const)('the Milky Way by its %s recipe and the same design turned over', generator => {
  const [design, mirrored] = pair(generator) as [ReturnType<typeof buildGalaxyStructureContext>, ReturnType<typeof buildGalaxyStructureContext>];

  it('holds its gas, its dust and its midplane at the mirrored places, to the last bit', () => {
    const [a, b] = [design, mirrored].map(ctx => { const made = prepareGasMaps(ctx.gas!, ctx, SIDE, SIDE, true, false); return rasterRows(ctx.gas!, ctx, made.rows, made, SIDE, false); });
    for (const key of ['map', 'aux'] as const) {
      const turned = new Float32Array(a![key].length);
      for (let row = 0; row < SIDE; row++) for (let j = 0; j < SIDE; j++) for (let c = 0; c < 4; c++) turned[4 * (row * SIDE + j) + c] = b![key][4 * (row * SIDE + SIDE - 1 - j) + c]!;
      expect(Buffer.compare(Buffer.from(turned.buffer), Buffer.from(a![key].buffer, a![key].byteOffset, a![key].byteLength))).toBe(0);
    }
  });

  it('bears its stars at the mirrored places', () => {
    const seed = design.params.seed >>> 0, [da, db] = [design, mirrored].map(sceneDust);
    for (let i = 0; i < 200; i++) {
      const s = birthSite(design.gas!, i, seed), t = birthSite(mirrored.gas!, i, seed);
      const [x, y, z] = birthplace(design.gas!, da!, i, 0, s.r, s.phi), [u, v, w] = birthplace(mirrored.gas!, db!, i, 0, t.r, t.phi);
      expect(Math.hypot(x - u, y + v, z - w)).toBeLessThan(1e-11);
    }
    const [a, b] = [design, mirrored].map(ctx => youngGroups(ctx)!);
    expect(a!.rows.length).toBe(b!.rows.length);
    let apart = 0;
    for (let i = 0; i < a!.rows.length; i += 5) apart = Math.max(apart, Math.abs(a!.rows[i]! - b!.rows[i]!), Math.abs(a!.rows[i + 1]! + b!.rows[i + 1]!), Math.abs(a!.rows[i + 3]! - b!.rows[i + 3]!));
    expect(apart).toBeLessThan(1e-6);
  });

  it('settles its disc at the same height', () => {
    const [a, b] = [design, mirrored].map(ctx => { settleDisc(ctx, 1200, false, stellarLight(ctx.params, ctx)); return ctx.gas!.tables.vertical; });
    expect(b).toEqual(a);
  });
});
