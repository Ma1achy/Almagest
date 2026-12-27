import { failed, succeeded, type Result } from '../../core/result';
import { AU, EARTH_KG, EARTH_M, SUN_K, SUN_KG, SUN_M } from '../../universe/systems/record';
import type { Moment } from '../../universe/time/clock';
import type { Common } from '../../universe/common';
import {
  TWELVE_BANDS,
  bandAroundUm,
  bandByName,
  bandFromEv,
  bandFromHz,
  bandFromUm,
  type BandId12,
  type SpectralBand,
} from './bands';
import { keepEnergy } from './energy';
import {
  FAMILY_IDS,
  gives,
  sayLightFault,
  takes,
  type DirectionClass,
  type EmissionPart,
  type FamilyId,
  type LightAddress,
  type LightFault,
  type ResolveOptions,
} from './face';
import type { PhysicalLightRecord } from './records';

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

export type VerbAnswerFault = { readonly kind: 'usage'; readonly say: string };

export interface LightVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how?: Common;
  readonly moment: Moment;
  readonly address: string | null;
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

export function representativeRecordForFamily(family: FamilyId, seed = 1): PhysicalLightRecord {
  switch (family) {
    case 'stars-and-corona':
      return {
        kind: 'stars-and-corona',
        address: 'audit:sun',
        seed,
        massKg: SUN_KG,
        radiusM: SUN_M,
        temperatureK: SUN_K,
        rotationDayS: 25.4 * 86400,
        ageGyr: 4.6,
        metalsDex: 0,
      };
    case 'dead-stars':
      return {
        kind: 'dead-stars',
        address: 'audit:pulsar',
        seed,
        remnantKind: 'neutron star',
        massKg: 1.4 * SUN_KG,
        radiusM: 12000,
        temperatureK: 8.5e5,
        rotationDayS: 0.033,
        ageGyr: 1e-6,
        magneticFieldG: 3.8e12,
      };
    case 'holes-and-jets':
      return {
        kind: 'holes-and-jets',
        address: 'audit:agn-hole',
        seed,
        massSun: 1e8,
        eddington: 0.1,
        jetStrength: 1.0,
      };
    case 'gas-by-kind':
      return {
        kind: 'gas-by-kind',
        address: 'audit:ionised-gas',
        gasKind: 'ionised',
        areaM2: (3.08567758e16) ** 2,
        thicknessM: 3.08567758e16,
        hydrogenDensityCm3: 15,
        temperatureK: 8000,
      };
    case 'dust':
      return {
        kind: 'dust',
        address: 'audit:ism-dust',
        areaM2: (3.08567758e16) ** 2,
        tauV: 1.0,
        heatingU: 1.0,
      };
    case 'worlds-day-night':
      return {
        kind: 'worlds-day-night',
        address: 'audit:earth',
        seed,
        worldMake: 'sea',
        massKg: EARTH_KG,
        radiusM: EARTH_M,
        warmthK: 288,
        pressurePa: 101325,
        rotationDayS: 86400,
        ageGyr: 4.5,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
        starDistanceM: AU,
        gases: { o2: 0.21, co2: 0.0004 },
      };
    case 'air-windows':
      return {
        kind: 'air-windows',
        address: 'audit:earth-air-ground',
        areaM2: 1.0,
        surfacePressurePa: 101325,
        observerAltitudeM: 0,
        gravityMS2: 9.80665,
        temperatureK: 288,
        gases: { o2: 0.21, co2: 0.0004 },
        wetSurface: true,
      };
    case 'seas':
      return {
        kind: 'seas',
        address: 'audit:ocean',
        areaM2: 1.0,
        depthM: 200,
        temperatureK: 289,
        liquid: 'water',
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      };
    case 'ground':
      return {
        kind: 'ground',
        address: 'audit:basalt-ground',
        areaM2: 1.0,
        material: 'basalt',
        temperatureK: 290,
        incidentIrradianceWm2: 500,
        incidentStarK: SUN_K,
      };
    case 'living-bodies':
      return {
        kind: 'living-bodies',
        address: 'audit:warm-deer',
        organism: 'warm-animal',
        areaM2: 1.8,
        massKg: 80,
        temperatureK: 304,
      };
    case 'towns':
      return {
        kind: 'towns',
        address: 'audit:town',
        areaM2: 3.6e7,
        population: 120000,
        ambientTemperatureK: 287,
        incidentIrradianceWm2: 200,
      };
    case 'fires':
      return {
        kind: 'fires',
        address: 'audit:wildfire',
        fireKind: 'wildfire',
        areaM2: 100,
        flameTemperatureK: 1380,
        sootOpticalDepthV: 1.2,
      };
    case 'ships':
      return {
        kind: 'ships',
        address: 'audit:ship',
        hullAreaM2: 450,
        hullMaterial: 'aluminium',
        hullTemperatureK: 285,
        reactorPowerW: 2.5e6,
        radiatorTemperatureK: 620,
        driveKind: 'fusion',
        thrustPowerW: 1e8,
      };
    case 'swarms':
      return {
        kind: 'swarms',
        address: 'audit:dyson-swarm',
        coverageFraction: 0.15,
        orbitRadiusM: AU,
        starTemperatureK: SUN_K,
        starRadiusM: SUN_M,
      };
    case 'the-web':
      return {
        kind: 'the-web',
        address: 'audit:milky-way',
        target: 'galaxy',
        stellarMassMsun: 5e10,
        sfrMsunYr: 1.65,
      };
    case 'first-light':
      return {
        kind: 'first-light',
        address: 'audit:cmb',
        areaM2: 1.0,
      };
  }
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

function parseBandFlag(flagText: string | undefined): Result< readonly SpectralBand[], LightFault> {
  if (!flagText || !flagText.trim()) return succeeded(TWELVE_BANDS);
  const spec = flagText.trim();
  if (spec.endsWith('um')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromUm(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
    const b = bandAroundUm(Number(spec.slice(0, -2)), 0.28, spec);
    return b.ok ? succeeded([b.value]) : b;
  }
  if (spec.endsWith('ev')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromEv(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
  }
  if (spec.endsWith('hz')) {
    const nums = spec.slice(0, -2).split('..').map(Number);
    if (nums.length === 2) {
      const b = bandFromHz(nums[0]!, nums[1]!, spec);
      return b.ok ? succeeded([b.value]) : b;
    }
  }
  const byName = bandByName(spec);
  return byName.ok ? succeeded([byName.value]) : byName;
}

export async function askLightVerb(
  ask: LightVerbAsk,
): Promise<Result<unknown, VerbAnswerFault>> {
  const [action = 'showcase', targetArg] = ask.args;
  const target = targetArg ?? ask.address ?? 'sample:galaxy:milky_way';
  const opts: ResolveOptions = { seed: ask.seed, how: ask.how };

  if (action === 'showcase' || action === 'twelve') {
    if (targetArg) {
      const row = twelveBandRow(targetArg, ask.moment, opts);
      return row.ok ? succeeded(row.value) : failed({ kind: 'usage', say: sayLightFault(row.error) });
    }
    const show = showcaseTwelveBands(ask.seed, ask.moment);
    return show.ok ? succeeded(show.value) : failed({ kind: 'usage', say: sayLightFault(show.error) });
  }

  if (action === 'pointer' || action === 'at') {
    const bands = parseBandFlag(ask.flags.band);
    if (!bands.ok) return failed({ kind: 'usage', say: sayLightFault(bands.error) });
    const rep = inspectPointerSpectrum(target, ask.moment, bands.value, opts);
    return rep.ok ? succeeded(rep.value) : failed({ kind: 'usage', say: sayLightFault(rep.error) });
  }

  if (action === 'takes') {
    const bands = parseBandFlag(ask.flags.band);
    if (!bands.ok) return failed({ kind: 'usage', say: sayLightFault(bands.error) });
    const list = [];
    for (const b of bands.value) {
      const t = takes(target, b, opts);
      if (!t.ok) return failed({ kind: 'usage', say: sayLightFault(t.error) });
      list.push(t.value);
    }
    return succeeded({ address: target, takes: list });
  }

  if (action === 'balance') {
    const inc = TWELVE_BANDS.map(b => ({ band: b, incidentWatts: b.id === 'visible' ? 1000 : 0 }));
    const bal = keepEnergy(target, inc, opts);
    return bal.ok ? succeeded(bal.value) : failed({ kind: 'usage', say: sayLightFault(bal.error) });
  }

  if (action === 'matrix') {
    const mat = familyTwelveBandMatrix(ask.moment, ask.seed);
    return mat.ok ? succeeded({ count: mat.value.length, cells: mat.value }) : failed({ kind: 'usage', say: sayLightFault(mat.error) });
  }

  return failed({
    kind: 'usage',
    say: 'Use spectrum [showcase|twelve|pointer|takes|balance|matrix] [address] [--band NAME|LO..HIum]',
  });
}
