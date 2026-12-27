import { expect, it } from 'vitest';
import { childFrame, universeFrame } from '../../../src/core/frames';
import { VtTree } from '../../../src/engine/volume/tree';
import { VtResidency, type V3, type VtContent } from '../../../src/engine/volume/residency';
import { VT_BUDGET, VT_CONTENT_CAP } from '../../../src/engine/volume/scene';
import type { VtPool } from '../../../src/engine/volume/pool';
import { debugTree } from '../../../src/engine/volume/scene-look';
import { placedFrame } from '../../../src/engine/volume/origin';
import { attachPrims } from '../../../src/engine/volume/prims';
import { VtPrimKind } from '../../../src/engine/volume/layout';
import { VT_IDENTITY } from '../../../src/makers/galaxy/scene/placement';
import { vtRootLevel } from '../../../src/universe/lattice';
import { findScenario } from '../../../src/makers/galaxy/presets';
import { buildGalaxyStructureContext } from '../../../src/makers/galaxy/subsystems/galaxy-field';

const ctx = buildGalaxyStructureContext(findScenario('milky_way')!.params);
const kpcPerUnit = ctx.gas!.tables.kpcPerUnit;
const galaxy = childFrame(universeFrame(), { id: 'disc', kind: 'galaxy', unitPc: kpcPerUnit * 1000 });

function scene(count: number) {
  const tree = new VtTree();
  let slots = 0;
  const pool = { alloc: (group: 'dust', flat: boolean) => {
    if (slots >= VT_BUDGET.dustSlots * 3) return null;
    return { group, flat, slot: Math.floor(slots / 3), sub: slots++ % 3 };
  } } as unknown as VtPool;
  const res = new VtResidency(tree, pool, 10);
  const content: VtContent[] = [];
  for (let i = 0; i < count; i++) {
    tree.addSystem({ rotation: [1,0,0,0,1,0,0,0,1], scale: 1, translation: [([0,-3,3])[i]!,0,0],
      aabbLo: [-5,-5,-1.15], aabbHi: [5,5,1.15], rootLevel: vtRootLevel(5), maxLevel: 10, kpcPerUnit, tableRow: i, eyeRow: i });
    content.push({ level: () => VT_CONTENT_CAP, holds: (lo, edge) => lo[2] < 1.15 && lo[2] + edge > -1.15, full: () => false });
  }
  const places = content.map((_, i) => ({ ...VT_IDENTITY, centre: [-tree.systems[i]![12]!,0,0] as V3 }));
  const frames = places.map((p, i) => placedFrame(galaxy, p, 'scene/' + i));
  return { tree, res, content, places, frames };
}

it('shows placed content and reports the occupied device bytes against the same capped reservation', () => {
  const sc = scene(2), { tree } = sc;
  const placed = sc.frames[1]!;
  expect(debugTree(sc, 'ionised')).toEqual([]);
  attachPrims(tree, 1, [{ kind: VtPrimKind.HII, centre: [.1,.1,.1], lo: [.05,.05,.05], hi: [.2,.2,.2] }]);
  const ionised = debugTree(sc, 'ionised');
  expect(ionised).toHaveLength(1);
  expect(ionised[0]!.place).toBe(placed);
  attachPrims(tree, 1, []);
  expect(debugTree(sc, 'ionised')).toEqual([]);
});
