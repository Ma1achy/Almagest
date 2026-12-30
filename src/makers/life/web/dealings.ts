import { smooth } from '../../land/terrain/noise';
import { isTall } from '../biospheres/habitat/matter';
import { livesIn } from '../biospheres/habitat/media';
import type { PlaceSpecies, PlaceWeb } from '../biospheres/web';

export type DealingKind = 'pollen' | 'seed' | 'partner' | 'parasite';
export interface Dealing { readonly kind: DealingKind; readonly fromId: string; readonly toId: string; readonly share: number; readonly why: string }
export interface Burden { readonly hostId: string; readonly takenGM2Yr: number; readonly grownGM2Yr: number; readonly breathedGM2Yr: number }
export interface Dealings { readonly dealings: readonly Dealing[]; readonly burdens: readonly Burden[]; readonly byWind: readonly string[] }

const CARRIER_KG = 0.2;
// source: Arneberg and others 1998, the more hosts in a place the more parasites each carries; the size of the share is PRIOR (Kuris and others 2008)
const BURDEN_AT_PER_M2 = 0.001, BURDEN = 0.02, MOST_BURDEN = 0.2;
// source: Lafferty and Kuris 2002, parasites grow by some tenth of what they take
const PARASITE_GROWTH = 0.1;
// source: Wang & Qiu 2006, some 80 % of land plants live with a fungus in their roots
const ROOT_FUNGUS = 0.8;

const animal = ({ record }: PlaceSpecies) => record.role === 'eater' || record.role === 'hunter';
const kgOf = (s: PlaceSpecies) => s.record.body.massKg.value * s.variant.massScale;
const visits = (s: PlaceSpecies) => s.densityPerM2 * s.activity;

export function dealingsOf(web: PlaceWeb): Dealings {
  const dealings: Dealing[] = [], byWind: string[] = [];
  const plants = web.species.filter(s => s.record.role === 'producer' && s.record.media.feeds.water < 0.95 && s.record.body.heightM.value >= 0.05);
  const carriers = web.species.filter(s => animal(s) && kgOf(s) < CARRIER_KG && (s.record.media.feeds.air > 0 || s.record.media.feeds.climb > 0));
  const fungi = web.species.filter(s => s.record.role === 'decomposer' && livesIn(s.record.media, 'land') > 0.5);
  for (const plant of plants) {
    const flowers = carriers.filter(c => c.record.gut.plants > 0), all = flowers.reduce((a, c) => a + visits(c), 0);
    if (all > 0 && !isTall(plant.record)) for (const c of flowers) dealings.push({ kind: 'pollen', fromId: c.record.id, toId: plant.record.id, share: visits(c) / all, why: `${c.record.name} takes food at ${plant.record.name} and carries its pollen on` });
    else byWind.push(plant.record.id);
    const eaten = web.meals.filter(m => m.foodId === plant.record.id), movers = eaten.flatMap(m => { const who = web.species.find(s => s.record.id === m.eaterId); return who && animal(who) ? [who] : []; });
    for (const mover of movers) {
      const share = movers.length ? eaten.find(m => m.eaterId === mover.record.id)!.shareOfFood : 0;
      dealings.push({ kind: 'seed', fromId: mover.record.id, toId: plant.record.id, share, why: `seed of ${plant.record.name} goes some ${Math.round(Math.sqrt(mover.homeRangeM2 / Math.PI))} m in ${mover.record.name}` });
    }
    const rootable = fungi.reduce((a, f) => a + f.biomassKgKm2, 0);
    for (const fungus of fungi) dealings.push({ kind: 'partner', fromId: fungus.record.id, toId: plant.record.id, share: ROOT_FUNGUS * fungus.biomassKgKm2 / rootable, why: `${fungus.record.name} brings ${plant.record.name} water and phosphorus and is paid in sugar` });
  }
  const burdens = web.species.filter(animal).map((host): Burden => {
    const share = Math.min(MOST_BURDEN, BURDEN * Math.sqrt(host.densityPerM2 / BURDEN_AT_PER_M2)) * smooth(-10, 15, web.place.dry?.meanWarmthC ?? web.place.wet?.meanWarmthC ?? 0);
    const takenGM2Yr = host.growsGM2Yr * share, grownGM2Yr = takenGM2Yr * PARASITE_GROWTH;
    dealings.push({ kind: 'parasite', fromId: `parasites of ${host.record.id}`, toId: host.record.id, share, why: `${host.densityPerKm2.toPrecision(2)} ${host.record.name} a square km pass their parasites on` });
    return { hostId: host.record.id, takenGM2Yr, grownGM2Yr, breathedGM2Yr: takenGM2Yr - grownGM2Yr };
  });
  return { dealings, burdens, byWind };
}
