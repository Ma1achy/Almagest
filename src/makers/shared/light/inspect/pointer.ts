import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { GivesReading, TakesReading } from '../reading';
import { succeeded, type Fault, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { TWELVE_BANDS, type SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import {
  gives,
  takes,
  type DirectionClass,
  type EmissionPart,
  type FamilyId,
  type LightAddress,
  type ResolveOptions,
} from '../face';

export interface PointerBandSlot {
  readonly bandId: string;
  readonly label: string;
  readonly umLo: number;
  readonly umHi: number;
  readonly evLo: number;
  readonly evHi: number;
  readonly totalWatts: number;
  readonly meanWattsPerHz: number;
  readonly byDirection: Readonly<Record<DirectionClass, number>>;
  readonly status: 'shining' | 'dark';
  readonly darkBecause?: string;
  readonly parts: readonly EmissionPart[];
  readonly takes: {
    readonly reflected: number;
    readonly letThrough: number;
    readonly swallowed: number;
    readonly spread: number;
    readonly reason: string;
    readonly source: string;
  };
}

export function dominantPart(slot: PointerBandSlot): string {
  return slot.parts.length ? slot.parts.reduce((a, b) => a.watts >= b.watts ? a : b).name : slot.darkBecause!;
}

export interface PointerSpectrumReport {
  readonly address: string;
  readonly family: FamilyId;
  readonly momentTicks: string;
  readonly sumAcrossBandsWatts: number;
  readonly bands: readonly PointerBandSlot[];
}

export function inspectPointerSpectrum(
  target: LightAddress,
  moment: Moment,
  bands: readonly SpectralBand[] = TWELVE_BANDS,
  options: ResolveOptions = {},
): Result<PointerSpectrumReport, LightFault> {
  return readSpectrum(target, moment, bands, {
    gives: band => gives(target, moment, band, options),
    takes: band => takes(target, moment, band, options),
  });
}

export function readSpectrum<E extends Fault>(target: LightAddress, moment: Moment, bands: readonly SpectralBand[], light: {
  gives(band: SpectralBand): Result<GivesReading, E>;
  takes(band: SpectralBand): Result<TakesReading, E>;
}): Result<PointerSpectrumReport, E> {
  const slots: PointerBandSlot[] = [];
  let sumAcrossBandsWatts = 0;
  let resolvedAddress = typeof target === 'string' ? target : target.address;
  let resolvedFamily: FamilyId = 'stars-and-corona';

  for (const band of bands) {
    const gRes = light.gives(band);
    if (!gRes.ok) return gRes;
    const tRes = light.takes(band);
    if (!tRes.ok) return tRes;

    const g = gRes.value;
    const t = tRes.value;
    resolvedAddress = g.address;
    resolvedFamily = g.family;
    sumAcrossBandsWatts += g.totalWatts;

    slots.push({
      bandId: band.id,
      label: band.label,
      umLo: band.umLo,
      umHi: band.umHi,
      evLo: band.evLo,
      evHi: band.evHi,
      totalWatts: g.totalWatts,
      meanWattsPerHz: g.meanWattsPerHz,
      byDirection: g.byDirection,
      status: g.status,
      ...(g.darkBecause ? { darkBecause: g.darkBecause } : {}),
      parts: g.parts,
      takes: {
        reflected: t.reflected,
        letThrough: t.letThrough,
        swallowed: t.swallowed,
        spread: t.spread,
        reason: t.reason,
        source: t.source,
      },
    });
  }

  return succeeded({
    address: resolvedAddress,
    family: resolvedFamily,
    momentTicks: String(moment),
    sumAcrossBandsWatts,
    bands: slots,
  });
}
