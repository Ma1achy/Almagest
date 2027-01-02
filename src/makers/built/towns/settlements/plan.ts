// source: cloud/settlements d2f53bc62 settlements/plan.ts
import { buildingFootprintsForLot } from '../../settlements/town/footprints';
import type { Point2 } from './land/geo.ts';
import type { Lot } from './towns.ts';

const lotUses: Partial<Record<Lot['use'], { farm?: boolean; naveM?: number }>> = {
  'home-farm': { farm: true }, 'sacred-small': { naveM: 8 }, 'sacred-great': { naveM: 13 },
};

export function block(lot: Lot): Point2[][] {
  const { farm, naveM } = lotUses[lot.use] ?? {};
  return buildingFootprintsForLot({
    ring: lot.ring, frontEdgeIndex: lot.front[0] ?? 0, planForm: lot.plan, closed: lot.closed,
    plotSeed: lot.id, parityIndex: lot.id, farm, use: naveM ? 'sacred' : 'home', naveM,
  }).map(ring => ring.map(([x, y]) => [x, y]));
}
