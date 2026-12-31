import { solarTemperatureK } from '../../../core/physics/constants';
import { childOf } from '../../../core/random/chain';
import type { Kelvin, Metres, MetresPerSecond2, Seconds, UnitInterval } from '../../../core/units';
import { placeKey, type PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { DepthZone, WildSeaZone } from '../../land/waters/depth';
import type { Vector3 } from '../flora/growth/kit';
import type { SeaHabitat } from './habitat';
import { BANDS, band, flat } from './stuff';
import { orbitalSpeedMS, type SwellSpec } from './surge';

export interface GeneratedSeaWorld {
  readonly id: string;
  readonly seed: number;
  readonly address: PlaceKey;
  readonly allSea: boolean;
  readonly starWarmthK: Kelvin;
  readonly gravityMS2: MetresPerSecond2;
  readonly bestWaterNm: number;
  readonly tropicalWarmthK: Kelvin;
  readonly coolShelfWarmthK: Kelvin;
  readonly salinityGKg: number;
  readonly calciteSaturation: UnitInterval;
  readonly baseKdPerM: number;
  readonly swellHeightM: Metres;
  readonly swellPeriodS: Seconds;
  readonly imaginedLife: boolean;
}

// source: three deterministic seeded worlds spanning Earth-like ocean, #182 all-sea world, and K-dwarf heavy-sea world
export const PROOF_WORLDS: readonly GeneratedSeaWorld[] = [
  {
    id: 'ocean-archipelago',
    seed: 101,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A3' }),
    allSea: false,
    starWarmthK: solarTemperatureK,
    gravityMS2: 9.81,
    bestWaterNm: 486,
    tropicalWarmthK: 299.6,
    coolShelfWarmthK: 285.8,
    salinityGKg: 35.0,
    calciteSaturation: 0.92,
    baseKdPerM: 0.065,
    swellHeightM: 1.35,
    swellPeriodS: 8.5,
    imaginedLife: false,
  },
  {
    id: 'all-sea-seamount',
    seed: 202,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 4, 1, 9], body: 'A2' }),
    allSea: true,
    starWarmthK: 6040,
    gravityMS2: 8.85,
    bestWaterNm: 478,
    tropicalWarmthK: 300.4,
    coolShelfWarmthK: 286.4,
    salinityGKg: 36.2,
    calciteSaturation: 0.88,
    baseKdPerM: 0.055,
    swellHeightM: 1.85,
    swellPeriodS: 10.2,
    imaginedLife: false,
  },
  {
    id: 'k-dwarf-heavy-sea',
    seed: 303,
    address: placeKey({ galaxy: '10/273/448/247/0', star: [8, 13, 1, 2, 5], body: 'A1' }),
    allSea: false,
    starWarmthK: 4450,
    gravityMS2: 12.2,
    bestWaterNm: 512,
    tropicalWarmthK: 298.8,
    coolShelfWarmthK: 285.2,
    salinityGKg: 33.8,
    calciteSaturation: 0.82,
    baseKdPerM: 0.072,
    swellHeightM: 1.25,
    swellPeriodS: 7.4,
    imaginedLife: false,
  },
];

export function makeWorldHabitat(
  world: GeneratedSeaWorld,
  spec: {
    readonly depthM: Metres;
    readonly warmthK: Kelvin;
    readonly slopeDeg: number;
    readonly sandShare: UnitInterval;
    readonly shelterShare: UnitInterval;
    readonly isNight: boolean;
    readonly moment: Moment;
    readonly kdPerM?: number;
    readonly swellHeightM?: Metres;
    readonly swellPeriodS?: Seconds;
    readonly stressOverrideDhw?: number;
    readonly ventActive?: boolean;
    readonly ventStrength?: UnitInterval;
    readonly ventFluidWarmthK?: Kelvin;
    readonly imaginedLife?: boolean;
  },
): SeaHabitat {
  const depthM = Math.max(0.2, spec.depthM);
  const kdPerM = spec.kdPerM ?? world.baseKdPerM;
  const slopeRad = (spec.slopeDeg * Math.PI) / 180;
  const bedNormal: Vector3 = [Math.sin(slopeRad), 0, Math.cos(slopeRad)];
  const steep = 1 - Math.cos(slopeRad);
  const swell: SwellSpec = {
    heightM: spec.swellHeightM ?? world.swellHeightM,
    periodS: spec.swellPeriodS ?? world.swellPeriodS,
    headingRad: Math.PI,
    bedDepthM: Math.max(depthM + 0.5, 2),
    driftMS: [0.16, 0.04],
    gravityMS2: world.gravityMS2,
  };
  const orbitalMS = orbitalSpeedMS(swell, -depthM);
  const flow = Math.min(1, Math.max(0, (orbitalMS + 0.12) / 1.5) * (1 - 0.55 * spec.shelterShare));
  const rawLight = Math.exp(-kdPerM * depthM) * (0.30 + 0.70 * Math.min(1, bedNormal[2] * 1.05));
  const lightShare = spec.isNight ? 0 : Math.min(1, Math.max(0, rawLight));
  const bandIrradianceWm2 = spec.isNight
    ? flat(0)
    : band(nm => {
        const redDrop = 0.42 * Math.max(0, Math.min(1, (nm - 560) / 140));
        return (420 / BANDS) * Math.exp(-(kdPerM + redDrop) * depthM);
      });
  const depthZone: DepthZone = spec.ventActive
    ? 'hydrothermal-vent'
    : depthM > 1000
      ? 'bathypelagic'
      : depthM > 200
        ? 'mesopelagic'
        : depthM < 10
          ? 'littoral'
          : 'epipelagic';
  const wildZone: WildSeaZone = spec.ventActive
    ? 'vents'
    : depthM > 200
      ? 'dark'
      : spec.warmthK < 290
        ? 'stalks'
        : 'shallows';
  return {
    seed: childOf(world.seed, 'land', Math.round(depthM * 10)),
    address: world.address,
    moment: spec.moment,
    submerged: true,
    bodyKind: 'sea',
    liquidKind: 'water',
    depthM,
    bedHeightM: -depthM,
    bedNormal,
    steep,
    sandShare: spec.sandShare,
    rockId: world.allSea ? 'basalt' : 'limestone',
    lightShare,
    bandIrradianceWm2,
    kdPerM,
    clearnessM: 1 / kdPerM,
    bestWaterNm: world.bestWaterNm,
    isNight: spec.isNight,
    starWarmthK: world.starWarmthK,
    gravityMS2: world.gravityMS2,
    swell,
    flow,
    currentEastMS: 0.16,
    currentNorthMS: 0.04,
    warmthK: spec.warmthK,
    warmestMonthK: spec.warmthK + 1.8,
    coldestMonthK: spec.warmthK - 2.2,
    annualMeanK: spec.warmthK,
    salinityGKg: world.salinityGKg,
    calciteSaturation: world.calciteSaturation,
    oxygenShare: 0.92,
    iceCoverShare: 0,
    ventActive: spec.ventActive ?? false,
    ventStrength: spec.ventStrength ?? 0,
    ventFluidWarmthK: spec.ventFluidWarmthK ?? 635,
    depthZone,
    wildZone,
    habitable: true,
    imaginedLife: spec.imaginedLife ?? world.imaginedLife,
    shelterShare: spec.shelterShare,
    waveEnergyFactor: Math.min(1, swell.heightM / 3.2),
    ...spec.stressOverrideDhw !== undefined && { stressOverrideDhw: spec.stressOverrideDhw },
    missingFaces: [],
  };
}
