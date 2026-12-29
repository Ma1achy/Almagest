import { childOf, draw } from '../../core/chain';
import { phase, rate, type Moment } from '../../universe/clock';
import { G, STEFAN } from '../../universe/systems/record';
import type { CivilisationSnapshot, WorldCauses, WorldPeopleRecord } from './people';
import {
  clampUnit,
  smoothStep,
  type Kelvin,
  type Metres,
  type Radians,
  type Ratio,
  type UnitDir3,
  type Watts,
  type WattsPerSquareMetre,
} from './units';

export interface OrbitalStation {
  readonly id: string;
  readonly kind: 'station' | 'relay' | 'telescope';
  readonly altitudeM: Metres;
  readonly orbitRadiusM: Metres;
  readonly inclinationRad: Radians;
  readonly nodeRad: Radians;
  readonly phaseAtMoment: Ratio;
  readonly periodS: number;
  readonly solarFluxWm2: WattsPerSquareMetre;
  readonly why: string;
}

export interface FleetShip {
  readonly id: string;
  readonly role: 'cargo' | 'survey' | 'colony' | 'miner';
  readonly fromBody: string;
  readonly toBody: string;
  readonly orbitRadiusM: Metres;
  readonly phaseAtMoment: Ratio;
  readonly why: string;
}

export interface OffworldOutpost {
  readonly id: string;
  readonly kind: 'moon-base' | 'asteroid-mine';
  readonly targetBody: string;
  readonly distanceFromHostM: Metres;
  readonly populationCount: number;
  readonly why: string;
}

export interface StellarSwarm {
  readonly active: boolean;
  readonly shellRadiusM: Metres;
  readonly collectorCount: number;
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
  readonly stations: readonly OrbitalStation[];
  readonly relays: readonly OrbitalStation[];
  readonly telescopes: readonly OrbitalStation[];
  readonly fleets: readonly FleetShip[];
  readonly outposts: readonly OffworldOutpost[];
  readonly swarm: StellarSwarm;
  readonly emissions: CivilisationEmissions;
}

// source: Boltzmann constant and atomic mass unit (SI 2019 exact values).
const BOLTZMANN_J_K = 1.380649e-23;
const ATOMIC_MASS_KG = 1.6605390666e-27;

function safeOrbitBandM(causes: WorldCauses): readonly [Metres, Metres] {
  const meanMolMass = 29 * ATOMIC_MASS_KG;
  const scaleHeightM =
    causes.pressurePa > 1
      ? (BOLTZMANN_J_K * Math.max(80, causes.temperatureK)) / (meanMolMass * Math.max(0.5, causes.gravityMs2))
      : 0;
  const minAltM = Math.max(45 * scaleHeightM, 0.025 * causes.radiusM, 1.5e5);
  const planetMassKg = (causes.gravityMs2 * causes.radiusM * causes.radiusM) / G;
  // source: Hill sphere radius estimate using a solar-mass reference host where star mass is inferred from luminosity.
  const estStarMassKg = 1.98847e30 * Math.pow(Math.max(0.01, causes.starLuminosityW / 3.828e26), 0.28);
  const hillRadiusM = causes.orbitRadiusM * Math.cbrt(planetMassKg / (3 * estStarMassKg));
  const maxAltM = Math.max(minAltM * 1.5, Math.min(0.2 * hillRadiusM - causes.radiusM, 8 * minAltM));
  return [minAltM, maxAltM];
}

function circularPeriodS(orbitRadiusM: Metres, causes: WorldCauses): number {
  const planetMassKg = (causes.gravityMs2 * causes.radiusM * causes.radiusM) / G;
  // source: Kepler's third law T = 2 * pi * sqrt(a^3 / (G * M)).
  return 2 * Math.PI * Math.sqrt((orbitRadiusM * orbitRadiusM * orbitRadiusM) / (G * Math.max(1e18, planetMassKg)));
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

  const electricFactor = hasElectric ? smoothStep(0.2, 0.9, snapshot.craft.steel) : 0;
  const urbanPop = snapshot.populationCount * snapshot.urbanShare;
  // source: outdoor artificial lighting ~35 W/urban-capita in electrified cities, ~0.8 W/capita flame-lit.
  const lightingPerCapitaW = 0.8 * smoothStep(0.1, 0.6, snapshot.craft.wood) + 34.2 * electricFactor;
  const nightLightPowerW = urbanPop * lightingPerCapitaW;

  const cleanTech = hasInterplanetary ? 0.15 : clampUnit(1 - 0.55 * snapshot.craft.beyond);
  const combustionFactor = hasSteam ? 1.8 * cleanTech : 0.35;
  const smokeFluxKgS = snapshot.populationCount * 1.2e-5 * combustionFactor;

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
      return radioPowerW / (4 * Math.PI * distanceM * distanceM);
    },
  };
}

export interface NeighbourBody {
  readonly address: string;
  readonly kind: 'moon' | 'belt';
  readonly distanceM: Metres;
}

// source: Stefan-Boltzmann; thin mirrors shine from both sides, those behind hidden by the share in front
export function swarmKelvin(powerW: Watts, share: Ratio, shellRadiusM: Metres): Kelvin {
  const area = share * (2 - share) * 4 * Math.PI * shellRadiusM * shellRadiusM;
  return powerW > 0 && area > 0 ? Math.sqrt(Math.sqrt(powerW / (area * STEFAN))) : 0;
}

export function buildOrbitalNets(
  causes: WorldCauses,
  peopleRecord: WorldPeopleRecord,
  snapshot: CivilisationSnapshot,
  currentMoment: Moment = snapshot.moment,
  neighbours: readonly NeighbourBody[] = [],
): OrbitalCivilisationNets {
  const seed = childOf(peopleRecord.peopleSeed, 'part', 90);
  const hasOrbit = snapshot.alive && snapshot.reachedMilestones.some(m => m.id === 'orbital-flight');
  const hasInterplanetary = snapshot.alive && snapshot.reachedMilestones.some(m => m.id === 'interplanetary');
  const hasSwarm = snapshot.alive && snapshot.reachedMilestones.some(m => m.id === 'stellar-gathering');

  const stations: OrbitalStation[] = [];
  const relays: OrbitalStation[] = [];
  const telescopes: OrbitalStation[] = [];
  const fleets: FleetShip[] = [];
  const outposts: OffworldOutpost[] = [];

  const solarFluxWm2 =
    causes.orbitRadiusM > 0 ? causes.starLuminosityW / (4 * Math.PI * causes.orbitRadiusM * causes.orbitRadiusM) : 0;

  if (hasOrbit) {
    const [minAltM, maxAltM] = safeOrbitBandM(causes);
    const stationCount = Math.min(8, 1 + Math.floor(Math.log10(Math.max(1000, snapshot.populationCount)) - 3));
    for (let i = 0; i < stationCount; i++) {
      const s = childOf(seed, 'individual', 100 + i);
      const frac = draw(s, 'orbit.station.alt');
      const altitudeM = minAltM * Math.pow(maxAltM / minAltM, frac * 0.45);
      const orbitRadiusM = causes.radiusM + altitudeM;
      const periodS = circularPeriodS(orbitRadiusM, causes);
      const basePhase = draw(s, 'orbit.station.phase');
      stations.push({
        id: `${causes.bodyAddress}/orbit/station-${i}`,
        kind: 'station',
        altitudeM,
        orbitRadiusM,
        inclinationRad: 0.12 + 0.9 * draw(s, 'orbit.station.inc'),
        nodeRad: 2 * Math.PI * draw(s, 'orbit.station.node'),
        phaseAtMoment: (basePhase + phase(currentMoment, rate(periodS))) % 1,
        periodS,
        solarFluxWm2,
        why: 'crew habitat and dock above atmosphere scale height',
      });
    }

    const relayCount = hasInterplanetary ? 6 : 3;
    const relayAltM = minAltM + (maxAltM - minAltM) * 0.65;
    const relayRadiusM = causes.radiusM + relayAltM;
    const relayPeriodS = circularPeriodS(relayRadiusM, causes);
    for (let i = 0; i < relayCount; i++) {
      const basePhase = i / relayCount;
      relays.push({
        id: `${causes.bodyAddress}/orbit/relay-${i}`,
        kind: 'relay',
        altitudeM: relayAltM,
        orbitRadiusM: relayRadiusM,
        inclinationRad: 0.02,
        nodeRad: 0,
        phaseAtMoment: (basePhase + phase(currentMoment, rate(relayPeriodS))) % 1,
        periodS: relayPeriodS,
        solarFluxWm2,
        why: 'equatorial radio relay ring covering all longitudes',
      });
    }

    const telescopeCount = hasInterplanetary ? 3 : 1;
    for (let i = 0; i < telescopeCount; i++) {
      const s = childOf(seed, 'individual', 200 + i);
      const altitudeM = minAltM + (maxAltM - minAltM) * (0.4 + 0.5 * draw(s, 'orbit.scope.alt'));
      const orbitRadiusM = causes.radiusM + altitudeM;
      const periodS = circularPeriodS(orbitRadiusM, causes);
      telescopes.push({
        id: `${causes.bodyAddress}/orbit/telescope-${i}`,
        kind: 'telescope',
        altitudeM,
        orbitRadiusM,
        inclinationRad: 0.5 + 0.8 * draw(s, 'orbit.scope.inc'),
        nodeRad: 2 * Math.PI * draw(s, 'orbit.scope.node'),
        phaseAtMoment: (draw(s, 'orbit.scope.phase') + phase(currentMoment, rate(periodS))) % 1,
        periodS,
        solarFluxWm2,
        why: 'orbital observatory above atmospheric blur and night glow',
      });
    }
  }

  if (hasInterplanetary) {
    for (const [i, { address: targetBody, kind: body, distanceM: distanceFromHostM }] of neighbours.entries()) {
      const kind = body === 'moon' ? 'moon-base' : 'asteroid-mine';
      const pop = Math.max(40, Math.round(snapshot.populationCount * (kind === 'moon-base' ? 0.002 : 0.0005)));
      outposts.push({
        id: `${causes.bodyAddress}/outpost/${i}`,
        kind,
        targetBody,
        distanceFromHostM,
        populationCount: pop,
        why: kind === 'moon-base' ? 'low-gravity lunar base and launch depot' : 'belt metal and volatile mine',
      });
      const shipSeed = childOf(seed, 'individual', 300 + i);
      const transferPeriodS = 86400 * (45 + 180 * draw(shipSeed, 'orbit.fleet.period'));
      fleets.push({
        id: `${causes.bodyAddress}/fleet/ship-${i}`,
        role: kind === 'asteroid-mine' ? 'miner' : 'cargo',
        fromBody: causes.bodyAddress,
        toBody: targetBody,
        orbitRadiusM: distanceFromHostM,
        phaseAtMoment: (draw(shipSeed, 'orbit.fleet.phase') + phase(currentMoment, rate(transferPeriodS))) % 1,
        why: `scheduled transfer craft serving ${targetBody}`,
      });
    }
  }

  let swarm: StellarSwarm = {
    active: false,
    shellRadiusM: 0,
    collectorCount: 0,
    collectedShare: 0,
    collectedPowerW: 0,
    wasteHeatK: 0,
    why: 'stellar gathering milestone not reached',
  };

  if (hasSwarm) {
    const collectedShare = snapshot.development.swarmCollectedShare;
    const shellRadiusM = Math.max(causes.orbitRadiusM, 3e10);
    const collectedPowerW = causes.starLuminosityW * collectedShare;
    const collectorCount = Math.max(1000, Math.round(1e6 * collectedShare));
    const wasteHeatK = swarmKelvin(collectedPowerW, collectedShare, shellRadiusM);
    swarm = {
      active: true,
      shellRadiusM,
      collectorCount,
      collectedShare,
      collectedPowerW,
      wasteHeatK,
      why: `collector swarm intercepting ${(collectedShare * 100).toFixed(2)}% of host star output`,
    };
  }

  const emissions = computeCivilisationEmissions(snapshot, swarm.collectedPowerW);

  return {
    bodyAddress: causes.bodyAddress,
    moment: currentMoment,
    stations,
    relays,
    telescopes,
    fleets,
    outposts,
    swarm,
    emissions,
  };
}

export function stationPositionOnUnitSphere(station: OrbitalStation): UnitDir3 {
  const angle = station.phaseAtMoment * 2 * Math.PI;
  const cosN = Math.cos(station.nodeRad);
  const sinN = Math.sin(station.nodeRad);
  const cosI = Math.cos(station.inclinationRad);
  const sinI = Math.sin(station.inclinationRad);
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  return [
    cosN * cosA - sinN * sinA * cosI,
    sinN * cosA + cosN * sinA * cosI,
    sinA * sinI,
  ];
}
