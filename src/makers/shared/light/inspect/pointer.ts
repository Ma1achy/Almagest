import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../../core/result';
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
  };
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
  const slots: PointerBandSlot[] = [];
  let sumAcrossBandsWatts = 0;
  let resolvedAddress = typeof target === 'string' ? target : target.address;
  let resolvedFamily: FamilyId = 'stars-and-corona';

  for (const band of bands) {
    const gRes = gives(target, moment, band, options);
    if (!gRes.ok) return gRes;
    const tRes = takes(target, band, options);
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
