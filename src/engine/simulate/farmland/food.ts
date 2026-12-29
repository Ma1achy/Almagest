import { failed, succeeded } from '../../../core/result';
import type { FarmFoodEvent, FarmFoodLog, FarmFoodSupply, FarmRegion } from '../../../makers/built/farmland/gives';
import type { Networks } from '../../../makers/built/networks/gives';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { atPlace } from '../../run/fields/addressed';

export interface FoodAccount {
  readonly openingG: bigint;
  readonly grownG: bigint;
  readonly broughtG: bigint;
  readonly eatenG: bigint;
  readonly storedG: bigint;
  readonly shippedG: bigint;
  readonly lostG: bigint;
  readonly overflowG: bigint;
  readonly unmetG: bigint;
  readonly harvests: readonly { readonly field: string; readonly planAreaM2: number; readonly speciesId: string; readonly grownG: bigint }[];
}

type Entries = Record<FarmFoodEvent['kind'], bigint>;
const empty = (): Entries => ({ harvest: 0n, arrival: 0n, departure: 0n, loss: 0n, ration: 0n });

export function countFarmFood(log: FarmFoodLog, moment: Moment, fields: ReadonlyMap<string, number>): Answer<FoodAccount> {
  const { openingG, capacityG, from, events } = log;
  if (openingG < 0n || capacityG < openingG || from > moment) {
    return failed({ kind: 'outside-law', law: 'farm food stores', says: 'Open the food account at or before the reading and within the store capacity.' });
  }
  const dates = new Map<Moment, Entries>(), seen = new Set<string>();
  const fieldsCut = new Map<string, Map<string, bigint>>();
  for (const event of events) {
    if (event.massG < 0n || event.moment < from || event.moment > moment || seen.has(event.id)) {
      return failed({ kind: 'outside-law', law: 'farm food event', says: `Give ${event.id} once, in the accounting dates, with a nonnegative mass in grams.` });
    }
    if (event.kind === 'harvest') {
      if (!fields.has(event.field) || !event.speciesId) {
        return failed({ kind: 'outside-law', law: 'farm harvest', says: `Give a field in the survey and a cultivated species for ${event.id}.` });
      }
      const crops = fieldsCut.get(event.field) ?? new Map<string, bigint>();
      crops.set(event.speciesId, (crops.get(event.speciesId) ?? 0n) + event.massG);
      fieldsCut.set(event.field, crops);
    }
    seen.add(event.id);
    const day = dates.get(event.moment) ?? empty();
    day[event.kind] += event.massG;
    dates.set(event.moment, day);
  }
  const ordered = [...dates].sort(([a], [b]) => a < b ? -1 : Number(a > b));
  let storedG = openingG, eatenG = 0n, unmetG = 0n, overflowG = 0n;
  const total = { harvest: 0n, arrival: 0n, departure: 0n, loss: 0n };
  for (const [at, flow] of ordered) {
    const availableG = storedG + flow.harvest + flow.arrival - flow.departure - flow.loss;
    if (availableG < 0n) return failed({ kind: 'outside-law', law: 'farm food stores', says: `Shipments and losses at ${at} exceed the stock on hand.` });
    const eatenNowG = flow.ration < availableG ? flow.ration : availableG;
    const remainingG = availableG - eatenNowG;
    storedG = remainingG < capacityG ? remainingG : capacityG;
    eatenG += eatenNowG;
    unmetG += flow.ration - eatenNowG;
    overflowG += remainingG - storedG;
    total.harvest += flow.harvest;
    total.arrival += flow.arrival;
    total.departure += flow.departure;
    total.loss += flow.loss;
  }
  const harvests = [...fieldsCut.keys()].sort().flatMap(field => {
    const crops = fieldsCut.get(field)!;
    return [...crops.keys()].sort().map(speciesId => ({ field, planAreaM2: fields.get(field)!, speciesId, grownG: crops.get(speciesId)! }));
  });
  return succeeded({ openingG, grownG: total.harvest, broughtG: total.arrival, eatenG, storedG,
    shippedG: total.departure, lostG: total.loss, overflowG, unmetG, harvests });
}

function hasFoodLog(networks: Networks): networks is Networks & FarmFoodSupply {
  return 'foodLog' in networks && typeof networks.foodLog === 'function';
}

export async function foodIn(take: Take, asked: PlaceAsked, region: FarmRegion): Promise<Answer<FoodAccount>> {
  const networks = await atPlace(take, 'networks', asked);
  if (!networks.ok) return networks;
  if (!hasFoodLog(networks.value)) return failed({ kind: 'part-not-in-yet', what: 'measured harvest, food transfers and stores for the region' });
  const ledger = networks.value.foodLog(region.address);
  if (!ledger.ok) return ledger;
  const fields = new Map(region.cells.flatMap(cell => cell.fields.map(field => [field.address, field.planAreaM2] as const)));
  return countFarmFood(ledger.value, asked.moment, fields);
}
