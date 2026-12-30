import { add, unit } from '../../../../core/math/vec';
import { lightSpeedMS } from '../../../../core/physics/constants';
import { TWELVE_BANDS, type SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { failed, succeeded, type Result } from '../../../../core/result';
import { nearestSteps, type Moment } from '../../../../universe/time/clock';
import { emitterColourOf, emitterGives, type EmitterColour, type EmitterRecord } from '../adapters/emit';
import type { Vec3 } from '../records';
import { auditHotThings, type HotAuditReport, type HotThingRecord } from './doctor';
import type { PlacedEmitter } from './gather';
import { evaluateNightView, sumEmittersByLevel } from './levels';

export interface GlowFieldReading {
  readonly bandId: string;
  readonly totalWatts: number;
  readonly fluxWm2: number;
  readonly unit: 'W/m²';
  readonly emitterCount: number;
  readonly peakTemperatureK: number;
}

export interface GlowLitTarget {
  readonly litAddress: string;
  readonly distanceM: number;
  readonly irradianceWm2: number;
  readonly surfaceWm2: number;
  readonly airWm2Sr: number;
  readonly unit: 'W/m²';
}

export interface GlowWhyRow {
  readonly address: string;
  readonly label: string;
  readonly totalWatts: number;
  readonly unit: 'W';
  readonly temperatureK: number | null;
  readonly colour: EmitterColour;
  readonly lights?: GlowLitTarget;
  readonly status: 'shining' | 'dark';
  readonly cause: string;
  readonly source: string;
}

export interface GlowOverlaySample {
  readonly viewId: 'glow-sources';
  readonly bandId: string;
  readonly fluxWm2: number;
  readonly log10FluxWm2: number | null;
  readonly unit: 'W/m²';
  readonly peakTemperatureK: number;
  readonly emitterCount: number;
  readonly dominantCause: string;
}

export const GLOW_OVERLAY_VIEW = {
  id: 'glow-sources',
  label: 'Glowing sources',
  sentence: 'Emissive flux in watts per square metre from warm surfaces, volumes and excited matter.',
  scale: 'Watts per square metre',
} as const;

export const GLOW_FIELD_SPEC = {
  id: 'ground.glow.flux',
  name: 'Local emitted flux',
  unit: 'W/m²',
  scale: 'ground',
  shape: 'ground',
  family: 'physics',
  colour: 'powers of ten',
  range: 'sample',
  finest: 'one ground cell',
  cost: 'one band',
  state: 'used',
  source: 'Unified surface and volume emission law',
} as const;

export type GlowVerbFault =
  | { readonly kind: 'usage'; readonly say: string }
  | { readonly kind: 'light-fault'; readonly fault: LightFault };

export function glowFieldSample(
  emitters: readonly (EmitterRecord | PlacedEmitter)[],
  cellAreaM2: number,
  moment: Moment,
  band: SpectralBand = TWELVE_BANDS[5]!,
): Result<GlowFieldReading, LightFault> {
  let totalWatts = 0;
  let peakTemperatureK = 0;
  for (const item of emitters) {
    const rec = 'record' in item ? item.record : item;
    const drivers = 'record' in item ? item.drivers : undefined;
    const g = emitterGives(rec, moment, band, drivers);
    if (!g.ok) return g;
    totalWatts += g.value.totalWatts;
    for (const part of g.value.parts) {
      if ((part.temperatureK ?? 0) > peakTemperatureK) peakTemperatureK = part.temperatureK!;
    }
  }
  const area = Math.max(1e-9, cellAreaM2);
  return succeeded({
    bandId: band.id,
    totalWatts,
    fluxWm2: totalWatts / area,
    unit: 'W/m²',
    emitterCount: emitters.length,
    peakTemperatureK,
  });
}

function litTargetFor(
  item: PlacedEmitter,
  moment: Moment,
  band: SpectralBand,
  litAddress: string,
): GlowLitTarget | undefined {
  const normal: Vec3 = item.record.shape.form === 'surface' && item.record.shape.normal
    ? unit(item.record.shape.normal)
    : unit(item.positionAt);
  const standOffM = Math.max(10, (item.radiusM ?? Math.sqrt(Math.max(1, item.record.areaM2) / Math.PI)) * 2);
  const observerPositionM = add(item.positionAt, normal, standOffM);
  const receiverNormal: Vec3 = [-normal[0], -normal[1], -normal[2]];
  const arrivalMoment = moment + nearestSteps(standOffM / lightSpeedMS) + 1n;
  const view = evaluateNightView(
    [item],
    {
      name: 'near-receiver',
      observerPositionM,
      observerNormal: receiverNormal,
      sample: { pixelRad: 0.001, normal: receiverNormal, toEye: normal, asymmetryG: 0.45 },
    },
    arrivalMoment,
    band,
  );
  if (!view.ok) return undefined;
  const lamps = view.value.reading.lamps;
  const surfaceWm2 = lamps
    ? lamps.beams.reduce((s, b) => s + b.surfaceWm2, lamps.rest.surfaceWm2)
    : view.value.reading.totalIrradianceWm2;
  const airWm2Sr = lamps
    ? lamps.beams.reduce((s, b) => s + b.airWm2Sr, lamps.rest.airWm2Sr)
    : 0;
  return {
    litAddress,
    distanceM: standOffM,
    irradianceWm2: view.value.reading.totalIrradianceWm2,
    surfaceWm2,
    airWm2Sr,
    unit: 'W/m²',
  };
}

export function glowWhyRows(
  emitters: readonly (EmitterRecord | PlacedEmitter)[],
  moment: Moment,
  band: SpectralBand = TWELVE_BANDS[5]!,
  litAddress?: string,
): Result<readonly GlowWhyRow[], LightFault> {
  const rows: GlowWhyRow[] = [];
  for (const item of emitters) {
    const isPlaced = 'record' in item;
    const rec = isPlaced ? item.record : item;
    const drivers = isPlaced ? item.drivers : undefined;
    const g = emitterGives(rec, moment, band, drivers);
    if (!g.ok) return g;
    const lead = [...g.value.parts].sort((a, b) => b.watts - a.watts)[0];
    const colour = emitterColourOf(rec, moment, drivers);
    const lights = isPlaced && litAddress ? litTargetFor(item, moment, band, litAddress) : undefined;
    rows.push({
      address: rec.address,
      label: rec.label ?? rec.id,
      totalWatts: g.value.totalWatts,
      unit: 'W',
      temperatureK: lead?.temperatureK ?? colour.temperatureK,
      colour,
      ...(lights && { lights }),
      status: g.value.status,
      cause: lead ? `${lead.name} (${lead.mechanism})` : g.value.darkBecause ?? 'Dark',
      source: lead?.source ?? rec.source,
    });
  }
  rows.sort((a, b) => b.totalWatts - a.totalWatts || (a.address < b.address ? -1 : a.address > b.address ? 1 : 0));
  return succeeded(rows);
}

export function glowOverlaySample(
  emitters: readonly (EmitterRecord | PlacedEmitter)[],
  cellAreaM2: number,
  moment: Moment,
  band: SpectralBand = TWELVE_BANDS[5]!,
): Result<GlowOverlaySample, LightFault> {
  const field = glowFieldSample(emitters, cellAreaM2, moment, band);
  if (!field.ok) return field;
  const rows = glowWhyRows(emitters, moment, band);
  if (!rows.ok) return rows;
  const lead = rows.value[0];
  return succeeded({
    viewId: GLOW_OVERLAY_VIEW.id,
    bandId: band.id,
    fluxWm2: field.value.fluxWm2,
    log10FluxWm2: field.value.fluxWm2 > 0 ? Math.log10(field.value.fluxWm2) : null,
    unit: 'W/m²',
    peakTemperatureK: field.value.peakTemperatureK,
    emitterCount: field.value.emitterCount,
    dominantCause: lead ? `${lead.label}: ${lead.cause}` : 'None',
  });
}

export function askGlowVerb(
  action: string,
  context: {
    readonly address: string;
    readonly moment: Moment;
    readonly cellAreaM2: number;
    readonly emitters: readonly (EmitterRecord | PlacedEmitter)[];
    readonly hotThings?: readonly HotThingRecord[];
    readonly band?: SpectralBand;
  },
): Result<
  | { readonly action: 'at'; readonly address: string; readonly momentTicks: string; readonly field: GlowFieldReading; readonly levelSumWatts?: number }
  | { readonly action: 'why'; readonly address: string; readonly momentTicks: string; readonly bandId: string; readonly rows: readonly GlowWhyRow[] }
  | { readonly action: 'overlay'; readonly address: string; readonly momentTicks: string; readonly overlay: GlowOverlaySample }
  | { readonly action: 'doctor'; readonly address: string; readonly momentTicks: string; readonly report: HotAuditReport },
  GlowVerbFault
> {
  const band = context.band ?? TWELVE_BANDS[5]!;
  if (action === 'at') {
    const field = glowFieldSample(context.emitters, context.cellAreaM2, context.moment, band);
    if (!field.ok) return failed({ kind: 'light-fault', fault: field.error });
    const placed = context.emitters.filter((item): item is PlacedEmitter => 'record' in item);
    const summed = placed.length === context.emitters.length && placed.length > 0
      ? sumEmittersByLevel(context.address, placed, context.moment, band)
      : undefined;
    if (summed && !summed.ok) return failed({ kind: 'light-fault', fault: summed.error });
    return succeeded({
      action: 'at',
      address: context.address,
      momentTicks: String(context.moment),
      field: field.value,
      ...(summed && { levelSumWatts: summed.value.totalWatts }),
    });
  }
  if (action === 'why') {
    const rows = glowWhyRows(context.emitters, context.moment, band, context.address);
    if (!rows.ok) return failed({ kind: 'light-fault', fault: rows.error });
    return succeeded({ action: 'why', address: context.address, momentTicks: String(context.moment), bandId: band.id, rows: rows.value });
  }
  if (action === 'overlay') {
    const overlay = glowOverlaySample(context.emitters, context.cellAreaM2, context.moment, band);
    if (!overlay.ok) return failed({ kind: 'light-fault', fault: overlay.error });
    return succeeded({ action: 'overlay', address: context.address, momentTicks: String(context.moment), overlay: overlay.value });
  }
  if (action === 'doctor') {
    const report = auditHotThings(context.hotThings ?? [], context.emitters, context.moment);
    return succeeded({ action: 'doctor', address: context.address, momentTicks: String(context.moment), report });
  }
  return failed({ kind: 'usage', say: 'Choose at, why, overlay or doctor for glow inspection.' });
}
