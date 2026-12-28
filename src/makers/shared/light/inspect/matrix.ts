import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { succeeded, type Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { TWELVE_BANDS, type BandId12 } from '../../../../core/physics/light/spectrum/bands';
import { FAMILY_IDS, gives, takes, type FamilyId, type LightAddress, type ResolveOptions } from '../face';
import { inspectPointerSpectrum } from './pointer';
import { representativeRecordForFamily } from './families';

export interface TwelveBandRow {
  readonly address: string;
  readonly family: FamilyId;
  readonly totalWatts: number;
  readonly bandsWatts: Readonly<Record<BandId12, number>>;
  readonly dominantPartByBand: Readonly<Record<BandId12, string>>;
}

export interface MatrixAuditCell {
  readonly family: FamilyId;
  readonly bandId: BandId12;
  readonly status: 'shining' | 'dark';
  readonly totalWatts: number;
  readonly explanation: string;
  readonly reflected: number;
  readonly letThrough: number;
  readonly swallowed: number;
  readonly spread: number;
  readonly source: string;
}

export function twelveBandRow(
  target: LightAddress,
  moment: Moment,
  options: ResolveOptions = {},
): Result<TwelveBandRow, LightFault> {
  const rep = inspectPointerSpectrum(target, moment, TWELVE_BANDS, options);
  if (!rep.ok) return rep;
  const bandsWatts = {} as Record<BandId12, number>;
  const dominantPartByBand = {} as Record<BandId12, string>;

  for (const slot of rep.value.bands) {
    const id = slot.bandId as BandId12;
    bandsWatts[id] = slot.totalWatts;
    if (slot.parts.length > 0) {
      const top = [...slot.parts].sort((a, b) => b.watts - a.watts)[0]!;
      dominantPartByBand[id] = top.name;
    } else {
      dominantPartByBand[id] = slot.darkBecause ?? 'Dark, because no source emits here';
    }
  }

  return succeeded({
    address: rep.value.address,
    family: rep.value.family,
    totalWatts: rep.value.sumAcrossBandsWatts,
    bandsWatts,
    dominantPartByBand,
  });
}

export function showcaseTwelveBands(
  seed: number,
  moment: Moment,
): Result<
  {
    readonly galaxy: TwelveBandRow;
    readonly world: TwelveBandRow;
    readonly town: TwelveBandRow;
  },
  LightFault
> {
  const gal = twelveBandRow('sample:galaxy:milky_way', moment, { seed });
  if (!gal.ok) return gal;
  const world = twelveBandRow('sample:world:earth', moment, { seed });
  if (!world.ok) return world;
  const town = twelveBandRow('sample:town:120000', moment, { seed });
  if (!town.ok) return town;
  return succeeded({ galaxy: gal.value, world: world.value, town: town.value });
}

export function familyTwelveBandMatrix(
  moment: Moment,
  seed = 1,
): Result<readonly MatrixAuditCell[], LightFault> {
  const cells: MatrixAuditCell[] = [];
  for (const family of FAMILY_IDS) {
    const rec = representativeRecordForFamily(family, seed);
    for (const band of TWELVE_BANDS) {
      const g = gives(rec, moment, band, { seed });
      if (!g.ok) return g;
      const t = takes(rec, band, { seed });
      if (!t.ok) return t;
      const explanation =
        g.value.status === 'shining'
          ? g.value.parts.map(p => `${p.name} (${p.mechanism})`).join('; ')
          : g.value.darkBecause ?? '';
      const sources =
        g.value.parts.length > 0
          ? g.value.parts.map(p => p.source).join(' | ')
          : t.value.source;
      cells.push({
        family,
        bandId: band.id,
        status: g.value.status,
        totalWatts: g.value.totalWatts,
        explanation,
        reflected: t.value.reflected,
        letThrough: t.value.letThrough,
        swallowed: t.value.swallowed,
        spread: t.value.spread,
        source: sources,
      });
    }
  }
  return succeeded(cells);
}
