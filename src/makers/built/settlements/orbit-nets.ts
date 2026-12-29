import { irradianceWm2, temperatureKFromFlux } from '../../../core/physics/light/stellar';
import type { Moment } from '../../../universe/time/clock';
import type { CivilisationSnapshot, WorldCauses } from './people';
import {
  clampUnit,
  smoothStep,
  type Kelvin,
  type Metres,
  type Ratio,
  type Watts,
  type WattsPerSquareMetre,
} from './units';

export interface StellarSwarm {
  readonly active: boolean;
  readonly shellRadiusM: Metres;
  readonly collectedShare: Ratio;
  readonly collectedPowerW: Watts;
  readonly wasteHeatK: Kelvin;
  readonly why: string;
}

export interface CivilisationEmissions {
  readonly nightLightPowerW: Watts;
  readonly smokeFluxKgS: number;
  readonly radioPowerW: Watts;
  readonly radioBandHz: readonly [number, number];
  readonly thermalExcessW: Watts;
  radioFluxWm2At(distanceM: Metres): WattsPerSquareMetre;
}

export interface OrbitalCivilisationNets {
  readonly bodyAddress: string;
  readonly moment: Moment;
  readonly swarm: StellarSwarm;
  readonly emissions: CivilisationEmissions;
}

export function computeCivilisationEmissions(
  snapshot: CivilisationSnapshot,
  swarmPowerW: Watts,
): CivilisationEmissions {
  if (!snapshot.alive || snapshot.populationCount <= 0) {
    return {
      nightLightPowerW: 0,
      smokeFluxKgS: 0,
      radioPowerW: 0,
      radioBandHz: [0, 0],
      thermalExcessW: 0,
      radioFluxWm2At: () => 0,
    };
  }

  const hasElectric = snapshot.reachedMilestones.some(m => m.id === 'electricity-radio');
  const hasSteam = snapshot.reachedMilestones.some(m => m.id === 'steam-industry');
  const hasInterplanetary = snapshot.reachedMilestones.some(m => m.id === 'interplanetary');
  const burnsFuel = snapshot.development.energy.woodW > 0 || snapshot.development.energy.fossilW > 0;

  const electricFactor = hasElectric ? smoothStep(0.2, 0.9, snapshot.craft.steel) : 0;
  const urbanPop = snapshot.populationCount * snapshot.urbanShare;
  // source: outdoor artificial lighting ~35 W/urban-capita in electrified cities, ~0.8 W/capita flame-lit.
  const flameLightW = burnsFuel ? 0.8 * smoothStep(0.1, 0.6, snapshot.craft.wood) : 0;
  const lightingPerCapitaW = flameLightW + 34.2 * electricFactor;
  const nightLightPowerW = urbanPop * lightingPerCapitaW;

  const cleanTech = hasInterplanetary ? 0.15 : clampUnit(1 - 0.55 * snapshot.craft.beyond);
  const combustionFactor = hasSteam ? 1.8 * cleanTech : 0.35;
  const smokeFluxKgS = burnsFuel ? snapshot.populationCount * 1.2e-5 * combustionFactor : 0;

  const radioPowerW = hasElectric
    ? Math.max(1e4, snapshot.totalPowerW * 3e-5 * (0.2 + 0.8 * electricFactor))
    : 0;
  const radioBandHz: readonly [number, number] = hasElectric ? [3e6, 3e10] : [0, 0];
  // source: First Law of Thermodynamics: total waste heat equals total power used (which includes swarmPowerW).
  const thermalExcessW = Math.max(snapshot.totalPowerW, swarmPowerW);

  return {
    nightLightPowerW,
    smokeFluxKgS,
    radioPowerW,
    radioBandHz,
    thermalExcessW,
    radioFluxWm2At(distanceM: Metres): WattsPerSquareMetre {
      if (radioPowerW <= 0 || !(distanceM > 0)) return 0;
      return irradianceWm2(radioPowerW, distanceM);
    },
  };
}

// source: Stefan-Boltzmann; thin mirrors shine from both sides, those behind hidden by the share in front
export function swarmKelvin(powerW: Watts, share: Ratio, shellRadiusM: Metres): Kelvin {
  const area = share * (2 - share) * 4 * Math.PI * shellRadiusM * shellRadiusM;
  return powerW > 0 && area > 0 ? temperatureKFromFlux(powerW / area) : 0;
}

export function buildOrbitalNets(causes: WorldCauses, snapshot: CivilisationSnapshot): OrbitalCivilisationNets {
  const hasSwarm = snapshot.alive && snapshot.development.swarmCollectedShare > 0;

  let swarm: StellarSwarm = {
    active: false,
    shellRadiusM: 0,
    collectedShare: 0,
    collectedPowerW: 0,
    wasteHeatK: 0,
    why: 'stellar gathering milestone not reached',
  };

  if (hasSwarm) {
    const collectedShare = snapshot.development.swarmCollectedShare;
    const shellRadiusM = Math.max(causes.orbitRadiusM, 3e10);
    const collectedPowerW = causes.starLuminosityW * collectedShare;
    const wasteHeatK = swarmKelvin(collectedPowerW, collectedShare, shellRadiusM);
    swarm = {
      active: true,
      shellRadiusM,
      collectedShare,
      collectedPowerW,
      wasteHeatK,
      why: `collector swarm intercepting ${(collectedShare * 100).toFixed(2)}% of host star output`,
    };
  }

  const emissions = computeCivilisationEmissions(snapshot, swarm.collectedPowerW);

  return {
    bodyAddress: causes.bodyAddress,
    moment: snapshot.moment,
    swarm,
    emissions,
  };
}
