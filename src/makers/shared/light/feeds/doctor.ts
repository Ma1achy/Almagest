import { TWELVE_BANDS, type SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { failed, succeeded, type Result } from '../../../../core/result';
import { placeKey, type PlaceParts } from '../../../../universe/address/place-key';
import type { Body } from '../../../../universe/systems/record';
import type { Moment } from '../../../../universe/time/clock';
import { emitterGives, emitterTakes, type EmitterRecord } from '../adapters/emit';
import { validateGivesReading, validateTakesReading } from '../reading';
import type { PlacedEmitter } from './gather';

// source: Draper point (~798 K) and near-IR incandescent threshold: anything above 700 K radiates measurably and must carry a lamp record.
export const HOT_THRESHOLD_K = 700;

export interface HotThingRecord {
  readonly address: string;
  readonly name: string;
  readonly temperatureK: number;
  readonly source: string;
}

export interface UnlitHotThing extends HotThingRecord {
  readonly says: string;
}

export interface HotAuditReport {
  readonly state: 'healthy' | 'fault';
  readonly thresholdK: number;
  readonly checkedThings: number;
  readonly checkedEmitters: number;
  readonly missing: readonly UnlitHotThing[];
  readonly brokenEmitters: readonly { readonly address: string; readonly why: string }[];
  readonly says: string;
}

export type GlowDoctorFault =
  | { readonly kind: 'unlit-hot-things'; readonly missing: readonly UnlitHotThing[] }
  | { readonly kind: 'broken-emitters'; readonly faults: readonly { readonly address: string; readonly why: string }[] };

export function extractHotBodies(
  systemParts: Pick<PlaceParts, 'galaxy' | 'star'>,
  bodies: readonly Body[],
): HotThingRecord[] {
  const hot: HotThingRecord[] = [];
  for (const body of bodies) {
    const temperatureK = body.kind === 'star' || body.make === 'star' ? body.temperature : body.warmth;
    if (temperatureK > HOT_THRESHOLD_K) {
      hot.push({
        address: placeKey({ galaxy: systemParts.galaxy, star: systemParts.star, body: body.id }),
        name: body.name,
        temperatureK,
        source: 'universe/systems/record.ts',
      });
    }
  }
  return hot;
}

export function auditHotThings(
  things: readonly HotThingRecord[],
  emitters: readonly (EmitterRecord | PlacedEmitter)[],
  moment: Moment = 0n,
): HotAuditReport {
  const byAddress = new Map<string, EmitterRecord>();
  for (const entry of emitters) {
    const rec = 'record' in entry ? entry.record : entry;
    byAddress.set(rec.address, rec);
  }

  const thermalBands: readonly SpectralBand[] = [TWELVE_BANDS[5]!, TWELVE_BANDS[6]!, TWELVE_BANDS[7]!];
  const missing: UnlitHotThing[] = [];
  const brokenEmitters: { readonly address: string; readonly why: string }[] = [];

  for (const thing of things) {
    if (!(thing.temperatureK > HOT_THRESHOLD_K)) continue;
    const found = byAddress.get(thing.address);
    if (!found) {
      missing.push({
        ...thing,
        says: `Hot thing '${thing.name}' at '${thing.address}' is ${Math.round(thing.temperatureK)} K (> ${HOT_THRESHOLD_K} K) with no lamp record.`,
      });
      continue;
    }
    let thermalWatts = 0;
    for (const band of thermalBands) {
      const g = emitterGives(found, moment, band);
      if (!g.ok) {
        brokenEmitters.push({ address: found.address, why: g.error.kind });
        break;
      }
      thermalWatts += g.value.totalWatts;
    }
    if (!(thermalWatts > 0)) {
      missing.push({
        ...thing,
        says: `Hot thing '${thing.name}' at '${thing.address}' (${Math.round(thing.temperatureK)} K) has a silent lamp record emitting 0 W across visible/near-IR/mid-IR.`,
      });
    }
  }

  const state = missing.length === 0 && brokenEmitters.length === 0 ? 'healthy' : 'fault';
  const says =
    state === 'healthy'
      ? `All ${things.filter(t => t.temperatureK > HOT_THRESHOLD_K).length} hot things above ${HOT_THRESHOLD_K} K have active lamp records.`
      : `${missing.length} hot thing(s) above ${HOT_THRESHOLD_K} K lack an active lamp record; ${brokenEmitters.length} emitter fault(s).`;

  return {
    state,
    thresholdK: HOT_THRESHOLD_K,
    checkedThings: things.length,
    checkedEmitters: byAddress.size,
    missing,
    brokenEmitters,
    says,
  };
}

export function doctorGlow(input: {
  readonly things: readonly HotThingRecord[];
  readonly emitters: readonly (EmitterRecord | PlacedEmitter)[];
  readonly moment: Moment;
  readonly bands?: readonly SpectralBand[];
}): Result<HotAuditReport, GlowDoctorFault> {
  const report = auditHotThings(input.things, input.emitters, input.moment);
  const brokenList = [...report.brokenEmitters];
  const bands = input.bands ?? [TWELVE_BANDS[5]!, TWELVE_BANDS[6]!, TWELVE_BANDS[7]!];

  for (const entry of input.emitters) {
    const rec = 'record' in entry ? entry.record : entry;
    const drivers = 'record' in entry ? entry.drivers : undefined;
    for (const band of bands) {
      const g = emitterGives(rec, input.moment, band, drivers);
      if (!g.ok) {
        brokenList.push({ address: rec.address, why: `gives(${band.id}): ${g.error.kind}` });
        continue;
      }
      const vg = validateGivesReading(g.value);
      if (!vg.ok) brokenList.push({ address: rec.address, why: `validateGives(${band.id}): ${vg.error.kind}` });
      if (rec.takesOptics || rec.surfaces?.length || rec.volumes?.length) {
        const t = emitterTakes(rec, band);
        if (t.ok) {
          const vt = validateTakesReading(t.value);
          if (!vt.ok) brokenList.push({ address: rec.address, why: `validateTakes(${band.id}): ${vt.error.kind}` });
        }
      }
    }
  }

  if (report.missing.length > 0) {
    return failed({ kind: 'unlit-hot-things', missing: report.missing });
  }
  if (brokenList.length > 0) {
    return failed({ kind: 'broken-emitters', faults: brokenList });
  }
  return succeeded({ ...report, brokenEmitters: brokenList });
}
