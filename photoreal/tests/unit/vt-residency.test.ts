// Residency for the Milky Way seen from the Sun (BRICKS 6, 9.1): the tree
// grows by footprint to the content level only, every brick is flat for an
// isolated disc, and the pinned set fits the desktop dust pool.
import { describe, expect, it } from 'vitest';
import { findScenario } from '../../src/photometric/presets';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import { prepareGasMaps } from '../../src/photometric/physics/dust/gas-maps';
import { SUN_POSITION } from '../../src/photometric/milky-way';
import { vtRootLevel } from '../../src/photometric/volume/lattice';
import { VtTree } from '../../src/photometric/volume/tree';
import { VtResidency, discContent } from '../../src/photometric/volume/residency';
import { VT_BUDGET_DESKTOP, type VtPool, type VtSlot } from '../../src/photometric/volume/pool';
import { vtMidplaneRange, vtMidplaneRows } from '../../src/photometric/volume/gas';

function countingPool(slots: number) {
  let full = 0, flat = 0;
  return {
    alloc(group: 'dust' | 'light', isFlat: boolean): VtSlot | null {
      if (isFlat) flat++; else full++;
      return full + Math.ceil(flat / 3) > slots ? null : { group, slot: full + flat, sub: 0, flat: isFlat };
    },
    free() {},
  } as unknown as VtPool;
}

describe('vt residency', () => {
  it('pins the Milky Way from the Sun inside the desktop dust pool', () => {
    const ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params);
    const gas = ctx.gas!, k = gas.tables.kpcPerUnit;
    const prep = prepareGasMaps(gas, ctx, 512, 512, false), P = prep.params;
    const mid = vtMidplaneRows(gas, ctx, prep.rows, 512);
    const rMax = gas.tables.maxR / k, half = Math.max(rMax, 4.8);
    const tree = new VtTree();
    const root = vtRootLevel(half);
    tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-half, -half, -1.15],
      aabbHi: [half, half, 1.15], rootLevel: root, maxLevel: 10, kpcPerUnit: k, tableRow: 8, lightRow: 153 });
    const rowAt = (r: number) => {
      const u = Math.log(Math.max(r, 1e-9) / P[0]!) / P[1]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
      const i = Math.min(Math.floor(x), 62), f = x - i;
      return P[16 + 8 * i + 2]! + f * (P[16 + 8 * (i + 1) + 2]! - P[16 + 8 * i + 2]!);
    };
    const content = discContent({ rMin: P[0]!, lnSpan: P[1]!, nR: 512, nPhi: 512, rMax, heights: r => ({ warm: rowAt(r), lifted: P[12]! }),
      haloZ: 1.15, haloR: 4.8, coarse: 0,
      midplane: (r0, r1) => vtMidplaneRange(mid, prep.rMin, prep.lnSpan, r0, r1) });
    const res = new VtResidency(tree, countingPool(VT_BUDGET_DESKTOP.dustSlots), 10);
    // Half-resolution march footprint (BRICKS 9.1): 2.6e-3 rad per pixel.
    const jobs = res.select(0, content, [{ eye: [...SUN_POSITION], pix: 2.6e-3 }]);
    console.log('vt residency MW@Sun', JSON.stringify(res.stats), 'jobs', jobs.length);
    expect(res.stats.overflow).toBe(0);
    expect(res.stats.full).toBe(0);
    expect(res.stats.flat / 3).toBeLessThanOrEqual(VT_BUDGET_DESKTOP.dustSlots);
  });
});
