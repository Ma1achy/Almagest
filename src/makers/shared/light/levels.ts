import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../core/result';
import type { Moment } from '../../../universe/time/clock';
import { TWELVE_BANDS, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { scaleEmitterRecord, type EmitterRecord } from './adapters/emit';
import {
  gives,
  takes,
  type EmissionPart,
  type FamilyId,
  type GivesReading,
  type LightAddress,
  type ResolveOptions,
} from './face';
import { buildGivesReading } from './reading';
import type { StarCoronaRecord } from './records';

export interface HierarchicalChild {
  readonly address: LightAddress;
  readonly screenInFront?: LightAddress;
}

export interface BandLevelComparison {
  readonly bandId: string;
  readonly farWatts: number;
  readonly nearSumWatts: number;
  readonly relativeDifference: number;
}

// source: Coarse-under-fine radiative consistency: far unresolved power in any band equals the sum of fine children attenuated once by any enclosing screen (e.g. swarm or atmosphere).
export function aggregateChildrenGives(
  parentAddress: string,
  parentFamily: FamilyId,
  children: readonly HierarchicalChild[],
  moment: Moment,
  band: SpectralBand,
  options: ResolveOptions = {},
): Result<GivesReading, LightFault> {
  const parts: EmissionPart[] = [];
  let totalAreaM2 = 0;
  let firstDarkReason = `Dark, because no child of '${parentAddress}' emits in '${band.id}'`;

  for (const child of children) {
    const childGive = gives(child.address, moment, band, options);
    if (!childGive.ok) return childGive;
    totalAreaM2 += childGive.value.areaM2;

    if (childGive.value.darkBecause) {
      firstDarkReason = childGive.value.darkBecause;
    }

    let transmission = 1;
    if (child.screenInFront !== undefined) {
      const screenTake = takes(child.screenInFront, moment, band, options);
      if (!screenTake.ok) return screenTake;
      transmission = screenTake.value.letThrough;
    }

    if (transmission > 0) {
      for (const p of childGive.value.parts) {
        if (p.watts * transmission > 0) {
          parts.push({
            ...p,
            name: `${childGive.value.address}: ${p.name}`,
            watts: p.watts * transmission,
          });
        }
      }
    }
  }

  return buildGivesReading({
    address: parentAddress,
    family: parentFamily,
    band,
    moment,
    areaM2: totalAreaM2,
    parts,
    darkBecause: firstDarkReason,
  });
}

export function decomposeSystemChildren(system: {
  readonly star: StarCoronaRecord;
  readonly worlds: readonly EmitterRecord[];
  readonly swarm?: EmitterRecord;
}): readonly HierarchicalChild[] {
  const list: HierarchicalChild[] = [
    {
      address: system.star,
      ...(system.swarm ? { screenInFront: system.swarm } : {}),
    },
  ];
  if (system.swarm) {
    list.push({ address: system.swarm });
  }
  for (const w of system.worlds) {
    list.push({ address: w });
  }
  return list;
}

export function decomposeTownDistricts(
  town: EmitterRecord,
  districtCount: number,
): readonly EmitterRecord[] {
  const n = Math.max(1, Math.floor(districtCount));
  const weights: number[] = [];
  let wSum = 0;
  for (let i = 0; i < n; i++) {
    const w = 1 + 0.35 * Math.cos((2 * Math.PI * i) / n);
    weights.push(w);
    wSum += w;
  }
  return weights.map((w, idx) => scaleEmitterRecord(town, w / wSum, `${town.address}/district-${idx + 1}`));
}

export function decomposeGroundTile(
  patch: EmitterRecord,
  subTiles = 4,
): readonly EmitterRecord[] {
  const n = Math.max(1, Math.floor(subTiles));
  return Array.from({ length: n }, (_, i) => scaleEmitterRecord(patch, 1 / n, `${patch.address}/sub-${i}`));
}

export function decomposeCanopyStand(
  stand: EmitterRecord,
  treeCount = 5,
): readonly EmitterRecord[] {
  const n = Math.max(1, Math.floor(treeCount));
  return Array.from({ length: n }, (_, i) => scaleEmitterRecord(stand, 1 / n, `${stand.address}/individual-${i}`));
}

export function compareLevelsAcrossBands(
  farAddress: LightAddress,
  nearChildren: readonly HierarchicalChild[],
  moment: Moment,
  bands: readonly SpectralBand[] = TWELVE_BANDS,
  options: ResolveOptions = {},
): Result<
  {
    readonly maxRelativeDifference: number;
    readonly perBand: readonly BandLevelComparison[];
  },
  LightFault
> {
  const perBand: BandLevelComparison[] = [];
  let maxRelativeDifference = 0;

  for (const band of bands) {
    const farRes = gives(farAddress, moment, band, options);
    if (!farRes.ok) return farRes;
    const nearRes = aggregateChildrenGives(
      farRes.value.address,
      farRes.value.family,
      nearChildren,
      moment,
      band,
      options,
    );
    if (!nearRes.ok) return nearRes;

    const farW = farRes.value.totalWatts;
    const nearW = nearRes.value.totalWatts;
    const denom = Math.max(farW, nearW);
    const rel = denom > 0 ? Math.abs(farW - nearW) / denom : 0;
    if (rel > maxRelativeDifference) maxRelativeDifference = rel;
    perBand.push({
      bandId: band.id,
      farWatts: farW,
      nearSumWatts: nearW,
      relativeDifference: rel,
    });
  }

  return succeeded({ maxRelativeDifference, perBand });
}
