import { two } from '../../core/math/det';
import { failed, succeeded } from '../../core/result';
import type { WaterReading } from '../../makers/land/waters/face';
import type { RiverRouting } from '../../makers/land/waters/rivers/runoff';
import { RESOURCE_SURVEY_LEVEL, surfaceCellIndex, surfaceCells } from '../../makers/life/biospheres/fields';
import type { ChangeRecord } from '../../names/change/record';
import type { Answer, PlaceAsked, Spot, Take } from '../../universe/address/faces';
import { placeKey, placeParts } from '../../universe/address/place-key';
import { read, YEAR_S, type Moment } from '../../universe/time/clock';

export const WATER_WITHDRAWAL = '@waters.withdrawalM3Yr';

interface WaterAccess {
  readonly moment: string;
  readonly bodyKind: WaterReading['bodyKind'];
  readonly fresh: boolean;
  readonly depthM: number;
  readonly waterTableDepthM: number;
  readonly riverFlowM3Yr?: number;
  readonly why: string;
}

interface Use {
  readonly availableM3Yr: number;
  readonly withdrawnM3Yr: number;
  readonly causes: readonly { readonly from: string; readonly m3Yr: number }[];
}

interface WaterRegion {
  readonly address: string;
  readonly areaM2: number;
  readonly runoffM3Yr: number;
  readonly afterUse: Answer<Use>;
}

export interface WaterSupply {
  readonly address: string;
  readonly moment: string;
  readonly runoffM3Yr: number;
  readonly afterUse: Answer<Use>;
  readonly regions: readonly WaterRegion[];
  readonly why: string;
  readonly missing: readonly { readonly kind: 'part-not-in-yet'; readonly what: string }[];
}

declare module '../../makers/land/waters/gives' {
  interface Waters {
    accessAt?(spot: Spot): Answer<WaterAccess>;
    supply?(): Promise<Answer<WaterSupply>>;
  }
}

// source: USGS, National Handbook of Recommended Methods for Water Data Acquisition, freshwater contains under 1,000 mg/L dissolved solids.
const FRESH_SALT_GKG = 1;

export function waterAccess(water: WaterReading, moment: Moment): WaterAccess {
  const fresh = water.present && water.liquid === 'water' && water.saltGKg < FRESH_SALT_GKG;
  return {
    moment: String(moment), bodyKind: water.bodyKind, fresh, depthM: water.depthM,
    waterTableDepthM: Math.max(0, water.bedHeightM - water.waterTableM),
    ...fresh && water.riverDischargeM3S !== undefined && { riverFlowM3Yr: water.riverDischargeM3S * YEAR_S },
    why: water.why,
  };
}

export function runoffByRegion(routing: Pick<RiverRouting, 'directions' | 'runoffM3S'>): Float64Array {
  const side = two(RESOURCE_SURVEY_LEVEL), regions = new Float64Array(6 * side * side);
  for (let i = 0; i < routing.runoffM3S.length; i++) {
    const localM3S = routing.runoffM3S[i]!;
    if (localM3S <= 0) continue;
    const region = surfaceCellIndex([routing.directions[3 * i]!, routing.directions[3 * i + 1]!, routing.directions[3 * i + 2]!], RESOURCE_SURVEY_LEVEL);
    regions[region]! += localM3S * YEAR_S;
  }
  return regions;
}

export function waterAfterUse(runoffM3Yr: number, moment: Moment, records: readonly ChangeRecord[]): Answer<Use> {
  const causes: Use['causes'][number][] = [];
  let withdrawnM3Yr = 0;
  for (const { field, since, value } of records) {
    if (field !== WATER_WITHDRAWAL) continue;
    const from = read(since);
    if (!from.ok) return failed({ kind: 'outside-law', law: WATER_WITHDRAWAL, says: from.error.message });
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      return failed({ kind: 'outside-law', law: WATER_WITHDRAWAL, says: 'Give a nonnegative annual use in cubic metres' });
    }
    if (from.value <= moment && value > 0) {
      causes.push({ from: since, m3Yr: value });
      withdrawnM3Yr += value;
    }
  }
  return succeeded({ availableM3Yr: Math.max(0, runoffM3Yr - withdrawnM3Yr), withdrawnM3Yr, causes });
}

function worldAfterUse(regions: readonly WaterRegion[]): Answer<Use> {
  let availableM3Yr = 0, withdrawnM3Yr = 0;
  const causes: Use['causes'][number][] = [];
  for (const region of regions) {
    const after = region.afterUse;
    if (!after.ok) return after;
    availableM3Yr += after.value.availableM3Yr;
    withdrawnM3Yr += after.value.withdrawnM3Yr;
    causes.push(...after.value.causes);
  }
  return succeeded({ availableM3Yr, withdrawnM3Yr, causes });
}

export async function waterSupply(
  asked: PlaceAsked, radiusM: number, routing: RiverRouting | undefined, take: Take,
): Promise<Answer<WaterSupply>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.star || !parts.value.body) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a world for the water supply' });
  }
  if (!routing) return failed({ kind: 'part-not-in-yet', what: 'rainfall routed through this world' });
  const { galaxy, star, body } = parts.value, address = placeKey({ galaxy, star, body });
  const totals = runoffByRegion(routing), changes = await take('changes');
  const regions = await Promise.all(surfaceCells(radiusM, RESOURCE_SURVEY_LEVEL).map(async ({ cell, areaM2 }, i) => {
    const address = placeKey({ galaxy, star, body, ground: cell }), runoffM3Yr = totals[i]!;
    const saved = changes.ok ? await changes.value.of({ ...asked, address }) : changes;
    return { address, areaM2, runoffM3Yr, afterUse: saved.ok ? waterAfterUse(runoffM3Yr, asked.moment, saved.value.records) : saved };
  }));
  return succeeded({
    address, moment: String(asked.moment), regions, runoffM3Yr: regions.reduce((sum, region) => sum + region.runoffM3Yr, 0),
    afterUse: worldAfterUse(regions), why: 'Rainfall becomes runoff at the source of each catchment',
    missing: [
      { kind: 'part-not-in-yet', what: 'sustainable spring and groundwater yield' },
      { kind: 'part-not-in-yet', what: 'lake storage and downstream capture limits' },
    ],
  });
}
