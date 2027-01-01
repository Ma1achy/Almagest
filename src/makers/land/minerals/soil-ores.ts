import { constantHeatK } from '../../../core/physics/matter/vapour';
import { decay } from '../terrain/history/laws';
import { LIQUID } from '../terrain/history/world';
import { clamp, smooth } from '../terrain/noise';
import type { Inventory } from '../../../universe/elements';
import type { PlateEdge } from '../planet-sites/living/gives';
import type { MineralMix, MineralName, TraceElements } from './catalogue';

export const ICE_SPECIES = ['waterIce', 'co2Ice', 'so2Ice', 'nh3Ice', 'ch4Ice', 'coIce', 'n2Ice'] as const;
export type IceSpecies = typeof ICE_SPECIES[number];

export interface IceState {
  readonly shares: Record<IceSpecies, number>;
  readonly totalShare: number;
  readonly dominantKind: IceSpecies | 'none';
}

// source: Clausius-Clapeyron sublimation curves [tripleK, triplePa, latentSublimationOverRK]
// source: (CRC Handbook & Fray & Schmitt 2009, Planet. Space Sci. 57:2053)
const ICE_CLAUSIUS: Record<IceSpecies, readonly [tripleK: number, triplePa: number, latentOverRK: number]> = {
  waterIce: [273.16, 611.657, 6148],
  so2Ice: [197.7, 1670, 4200],
  nh3Ice: [195.4, 6060, 3754],
  co2Ice: [216.58, 5.18e5, 3116],
  ch4Ice: [90.67, 11700, 1170],
  coIce: [68.15, 15350, 990],
  n2Ice: [63.15, 12520, 830],
};

export function iceSublimationK(species: IceSpecies, pressurePa: number): number {
  const [tripleK, triplePa, latentOverRK] = ICE_CLAUSIUS[species];
  return Math.min(tripleK, constantHeatK(clamp(pressurePa, 1e-4, triplePa), triplePa, tripleK, latentOverRK));
}

export function stableIceShares(
  temperatureK: number,
  pressurePa: number,
  available: Partial<Record<IceSpecies, number>>,
): IceState {
  const shares = {} as Record<IceSpecies, number>;
  let total = 0;
  let dominantKind: IceSpecies | 'none' = 'none';
  let highest = 0;
  for (const species of ICE_SPECIES) {
    const supply = Math.max(0, available[species] ?? 0);
    const limitK = iceSublimationK(species, pressurePa);
    const frozen = supply * smooth(limitK + 4, limitK - 4, temperatureK);
    shares[species] = frozen;
    total += frozen;
    if (frozen > highest && frozen > 1e-3) {
      highest = frozen;
      dominantKind = species;
    }
  }
  return { shares, totalShare: clamp(total, 0, 1), dominantKind };
}

export const ORE_KINDS = [
  'none',
  'iron-oxide',
  'titanium',
  'nickel-iron',
  'sulphide',
  'sulphur',
  'evaporite-salt',
  'diamond-carbide',
  'graphite',
  'radiogenic',
  'phosphate',
] as const;
export type OreKind = typeof ORE_KINDS[number];

export interface OreDeposit {
  readonly kind: Exclude<OreKind, 'none'>;
  readonly mineral: MineralName;
  readonly gradeShare: number;
  readonly why: string;
}

export interface OreSummary {
  readonly deposits: readonly OreDeposit[];
  readonly primaryKind: OreKind;
  readonly gradeShare: number;
}

export function evaluateOres(
  minerals: MineralMix,
  traces: TraceElements,
  context: {
    readonly volcanic: number;
    readonly hydrothermal: number;
    readonly oxidized: boolean;
    readonly hadWater?: boolean;
    readonly plateEdge?: PlateEdge;
    readonly nearVent?: boolean;
    readonly crustAgeMyr?: number;
  },
): OreSummary {
  const deposits: OreDeposit[] = [];
  const amount = (name: MineralName) => minerals[name] ?? 0;

  const ironOxide = amount('haematite') + amount('magnetite') + amount('goethite');
  if (ironOxide >= 0.08) {
    const ironWhy = context.plateEdge === 'meeting' || context.plateEdge === 'sinking'
      ? 'Iron oxide concentrated along a convergent plate margin'
      : context.nearVent
        ? 'Iron oxide concentrated around a volcanic vent'
        : context.hadWater !== false && context.plateEdge === 'spreading'
          ? 'Hydrothermal iron oxide precipitated near a spreading ridge'
          : context.crustAgeMyr !== undefined && context.crustAgeMyr >= 250 && context.oxidized
            ? `Ancient iron-oxide horizon preserved in ${Math.round(context.crustAgeMyr)} Myr crust`
            : context.oxidized
              ? 'Oxidised iron precipitated from iron-bearing rock or ancient seas'
              : 'Magmatic iron oxide segregated from iron-rich melt';
    deposits.push({
      kind: 'iron-oxide',
      mineral: amount('haematite') >= amount('magnetite') ? 'haematite' : 'magnetite',
      gradeShare: ironOxide,
      why: ironWhy,
    });
  }

  const ilmenite = amount('ilmenite');
  if (ilmenite >= 0.04) {
    deposits.push({
      kind: 'titanium',
      mineral: 'ilmenite',
      gradeShare: ilmenite,
      why: 'Titanium concentrated in late-stage iron-rich basaltic melt',
    });
  }

  const metal = amount('kamacite');
  if (metal >= 0.08) {
    deposits.push({
      kind: 'nickel-iron',
      mineral: 'kamacite',
      gradeShare: metal,
      why: 'Unreduced iron-nickel metal exposed from core or undifferentiated rock',
    });
  }

  const sulphide = amount('troilite') + amount('pyrite') + amount('oldhamite') + amount('niningerite');
  if (sulphide >= 0.04) {
    const sulphideWhy = context.hadWater !== false && (context.nearVent || context.plateEdge === 'spreading')
      ? 'Hydrothermal sulphide veins precipitated along a volcanic vent or spreading ridge'
      : context.hadWater !== false && context.plateEdge === 'sliding'
        ? 'Hydrothermal sulphide veins precipitated along a sliding plate fault'
        : context.hadWater !== false && context.hydrothermal > 0.25
          ? 'Hydrothermal sulphide veins precipitated along volcanic or fault conduits'
          : 'Immiscible sulphide phase formed in reduced or sulphur-rich melt';
    deposits.push({
      kind: 'sulphide',
      mineral: amount('pyrite') >= amount('troilite') ? 'pyrite' : 'troilite',
      gradeShare: sulphide,
      why: sulphideWhy,
    });
  }

  const sulphur = amount('sulphur') + amount('redSulphur');
  if (sulphur >= 0.10) {
    deposits.push({
      kind: 'sulphur',
      mineral: amount('sulphur') >= amount('redSulphur') ? 'sulphur' : 'redSulphur',
      gradeShare: sulphur,
      why: 'Volcanic fumarole and plume sulphur condensed onto cold ground',
    });
  }

  const salt = amount('halite') + amount('gypsum') + amount('kieserite') + amount('epsomite') + amount('natrite');
  if (salt >= 0.08 && context.hadWater !== false) {
    deposits.push({
      kind: 'evaporite-salt',
      mineral: amount('halite') >= amount('gypsum') ? 'halite' : 'gypsum',
      gradeShare: salt,
      why: 'Evaporation of mineral-bearing brine left soluble salts in a dry basin',
    });
  }

  const hardCarbon = amount('diamond') + amount('carbide');
  if (hardCarbon >= 0.05) {
    deposits.push({
      kind: 'diamond-carbide',
      mineral: amount('diamond') >= amount('carbide') ? 'diamond' : 'carbide',
      gradeShare: hardCarbon,
      why: 'High-pressure carbon-rich lower crust or impact uplift exposed diamond and silicon carbide',
    });
  }

  const graphite = amount('graphite');
  if (graphite >= 0.05) {
    deposits.push({
      kind: 'graphite',
      mineral: 'graphite',
      gradeShare: graphite,
      why: 'Carbon floated on a reduced magma ocean or concentrated by metamorphism',
    });
  }

  const radGrade = traces.Th + traces.U;
  if (traces.Th >= 4e-6 || traces.U >= 1.5e-6) {
    deposits.push({
      kind: 'radiogenic',
      mineral: traces.Th >= traces.U ? 'thoria' : 'urania',
      gradeShare: radGrade,
      why: 'Incompatible thorium and uranium concentrated in late residual or granitic melts',
    });
  }

  const phosphate = amount('apatite');
  if (phosphate >= 0.015) {
    deposits.push({
      kind: 'phosphate',
      mineral: 'apatite',
      gradeShare: phosphate,
      why: 'Phosphorus concentrated into apatite during crust evolution and weathering',
    });
  }

  deposits.sort((a, b) => b.gradeShare - a.gradeShare);
  const top = deposits[0];
  return {
    deposits,
    primaryKind: top ? top.kind : 'none',
    gradeShare: top ? clamp(top.gradeShare, 0, 1) : 0,
  };
}

export interface SoilFood {
  readonly fertility: number;
  readonly pH: number;
  readonly salinity: number;
  readonly organicShare: number;
  readonly availableN: number;
  readonly availableP: number;
  readonly availableK: number;
  readonly availableCa: number;
  readonly availableMg: number;
  readonly availableFe: number;
}

export function evaluateSoil(
  minerals: MineralMix,
  elements: Inventory,
  traces: TraceElements,
  context: {
    readonly temperatureK: number;
    readonly runoffMYr: number;
    readonly weathering: number;
    readonly pressurePa: number;
    readonly nitrogenAirShare: number;
    readonly lifeActive: boolean;
    readonly iceShare: number;
  },
): SoilFood {
  const rate = context.pressurePa > 611 && context.temperatureK > 270
    ? decay(context.temperatureK, Math.max(0, context.runoffMYr), LIQUID.water)
    : 0;
  const amount = (name: MineralName) => minerals[name] ?? 0;

  const organicShare = clamp(amount('humus'), 0, 1);
  const carbonate = amount('calcite') + amount('dolomite') + amount('magnesite');
  const alkaliSalt = amount('natrite');
  const acidPhase = amount('pyrite') + amount('acidHydrate') + amount('sulphur');
  const mafic = amount('forsterite') + amount('fayalite') + amount('diopside') + amount('hedenbergite') + amount('enstatite') + amount('ferrosilite');
  const felsic = amount('quartz') + amount('orthoclase') + amount('kaolinite');

  // source: soil pH buffering by carbonate, alkaline, silicate and sulphide-acid phases
  const pH = clamp(
    6.8 + 1.4 * Math.min(1, carbonate * 6) + 2.4 * Math.min(1, alkaliSalt * 8)
      + 0.4 * mafic - 0.8 * felsic - 3.6 * Math.min(1, acidPhase * 5) - 0.5 * organicShare,
    2.0,
    10.5,
  );

  const salinity = clamp(
    (amount('halite') + amount('epsomite') + amount('kieserite') + amount('natrite')) * 4,
    0,
    1,
  );

  const availableCa = rate * elements.Ca;
  const availableMg = rate * elements.Mg;
  const availableK = rate * traces.K * 2.5;
  const availableP = rate * traces.P * 8;
  const availableFe = rate * elements.Fe * clamp(10 ** (7.0 - pH), 0.1, 2);
  const availableN = context.lifeActive && rate > 0
    ? rate * (0.04 * organicShare + 0.004 * context.nitrogenAirShare * context.weathering)
    : 0;

  const score = (value: number, scale: number) => 1 - Math.exp(-Math.max(0, value) / scale);
  const mineralScore = (
    score(availableCa, 0.012)
    + score(availableMg, 0.008)
    + score(availableK, 0.006)
    + score(availableP, 0.0015)
    + score(availableFe, 0.008)
  ) / 5;
  const nitrogenScore = context.lifeActive ? score(availableN, 0.002) : 0.25;
  const phPenalty = Math.exp(-(((pH - 6.7) / 2.4) ** 2));
  const saltPenalty = Math.exp(-3.5 * salinity);
  const thawFactor = 1 - clamp(context.iceShare, 0, 1);
  const regolithFactor = smooth(0.02, 0.35, context.weathering + organicShare);
  const fertility = clamp(
    mineralScore * (0.4 + 0.6 * nitrogenScore) * phPenalty * saltPenalty * thawFactor * regolithFactor,
    0,
    1,
  );

  return {
    fertility,
    pH,
    salinity,
    organicShare,
    availableN,
    availableP,
    availableK,
    availableCa,
    availableMg,
    availableFe,
  };
}
