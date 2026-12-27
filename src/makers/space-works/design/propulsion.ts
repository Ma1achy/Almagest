import { failed, succeeded, type Result } from '../../../core/result';
import type { Atom, Inventory } from '../../../universe/elements';
import type { SpaceWorkFault } from '../faults';
import { elementsProvideAtoms } from './materials';
import {
  LIGHT_SPEED_MS,
  RADIATOR_EMISSIVITY,
  STANDARD_GRAVITY_MS2,
  STEFAN_BOLTZMANN,
  type CubicMetres,
  type Kelvin,
  type Kilograms,
  type MetersPerSecond,
  type Newtons,
  type Ratio,
  type Seconds,
  type SquareMetres,
  type Watts,
} from '../units';

export type DriveKind =
  | 'alcohol-lox'
  | 'kerosene-lox'
  | 'methane-lox'
  | 'hydrogen-lox'
  | 'storable-hypergolic'
  | 'solid-grain'
  | 'solar-electric'
  | 'nuclear-thermal'
  | 'nuclear-pulse'
  | 'fusion-torch'
  | 'interstellar-fusion'
  | 'solar-sail'
  | 'laser-beam-sail'
  | 'antimatter-pion'
  | 'rule-bent';

export interface DriveSpec {
  readonly id: DriveKind;
  readonly name: string;
  readonly seaExhaustMs: MetersPerSecond;
  readonly vacExhaustMs: MetersPerSecond;
  readonly propellantDensityKgM3: number;
  readonly enginePowerPerKgW: number;
  readonly engineThrustToWeight: number;
  readonly wasteHeatShareOfJet: Ratio;
  readonly radiatorTempK: Kelvin;
  readonly tankMassPerPropKg: Ratio;
  readonly minTechLevel: Ratio;
  readonly requiredAtoms: readonly Atom[];
  readonly surfaceCapable: boolean;
  readonly propellantless: boolean;
  readonly imagined: boolean;
  readonly brokenRule?: string;
}

// source: src/makers/made/core/src/craft/size.rs FUELS and src/kinds/space-ship/work.ts JET=8900, ALPHA=9e5, LOST=0.002
export const DRIVE_SPECS: readonly DriveSpec[] = [
  {
    id: 'alcohol-lox',
    name: 'alcohol and liquid oxygen',
    seaExhaustMs: 225 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 262 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 990,
    enginePowerPerKgW: 3.5e5,
    engineThrustToWeight: 32,
    wasteHeatShareOfJet: 0.0,
    radiatorTempK: 310,
    tankMassPerPropKg: 0.045,
    minTechLevel: 0.22,
    requiredAtoms: ['C', 'H', 'O'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'solid-grain',
    name: 'aluminium-rubber solid grain',
    seaExhaustMs: 242 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 268 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 1750,
    enginePowerPerKgW: 8e5,
    engineThrustToWeight: 220,
    wasteHeatShareOfJet: 0.0,
    radiatorTempK: 310,
    tankMassPerPropKg: 0.085,
    minTechLevel: 0.26,
    requiredAtoms: ['Al', 'O', 'Cl'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'storable-hypergolic',
    name: 'hydrazine and nitrogen tetroxide',
    seaExhaustMs: 278 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 316 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 1180,
    enginePowerPerKgW: 5e5,
    engineThrustToWeight: 75,
    wasteHeatShareOfJet: 0.0005,
    radiatorTempK: 320,
    tankMassPerPropKg: 0.028,
    minTechLevel: 0.28,
    requiredAtoms: ['N', 'H', 'O'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'kerosene-lox',
    name: 'kerosene and liquid oxygen',
    seaExhaustMs: 282 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 315 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 1020,
    enginePowerPerKgW: 7e5,
    engineThrustToWeight: 140,
    wasteHeatShareOfJet: 0.0,
    radiatorTempK: 320,
    tankMassPerPropKg: 0.024,
    minTechLevel: 0.28,
    requiredAtoms: ['C', 'H', 'O'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'methane-lox',
    name: 'liquid methane and liquid oxygen',
    seaExhaustMs: 330 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 372 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 830,
    enginePowerPerKgW: 8.5e5,
    engineThrustToWeight: 175,
    wasteHeatShareOfJet: 0.0,
    radiatorTempK: 330,
    tankMassPerPropKg: 0.032,
    minTechLevel: 0.42,
    requiredAtoms: ['C', 'H', 'O'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'hydrogen-lox',
    name: 'liquid hydrogen and liquid oxygen',
    seaExhaustMs: 366 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 450 * STANDARD_GRAVITY_MS2,
    propellantDensityKgM3: 320,
    enginePowerPerKgW: 6.5e5,
    engineThrustToWeight: 82,
    wasteHeatShareOfJet: 0.0,
    radiatorTempK: 330,
    tankMassPerPropKg: 0.068,
    minTechLevel: 0.34,
    requiredAtoms: ['H', 'O'],
    surfaceCapable: true,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'solar-electric',
    name: 'noble-gas Hall / ion thruster',
    seaExhaustMs: 0,
    vacExhaustMs: 32000,
    propellantDensityKgM3: 1400,
    enginePowerPerKgW: 350,
    engineThrustToWeight: 0.002,
    wasteHeatShareOfJet: 0.22,
    radiatorTempK: 420,
    tankMassPerPropKg: 0.04,
    minTechLevel: 0.46,
    requiredAtoms: ['Ar'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'nuclear-thermal',
    name: 'solid-core nuclear thermal hydrogen',
    seaExhaustMs: 700 * STANDARD_GRAVITY_MS2,
    vacExhaustMs: 8900,
    propellantDensityKgM3: 71,
    enginePowerPerKgW: 9e5,
    engineThrustToWeight: 4,
    wasteHeatShareOfJet: 0.002,
    radiatorTempK: 850,
    tankMassPerPropKg: 0.078,
    minTechLevel: 0.52,
    requiredAtoms: ['H'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  // source: src/makers/made/core/src/craft/ship.rs solar sail film 0.004 kg/m2 under 1 AU sunlight (~2.2e-3 m/s2 unloaded)
  {
    id: 'solar-sail',
    name: 'reflective photon solar sail',
    seaExhaustMs: 0,
    vacExhaustMs: LIGHT_SPEED_MS,
    propellantDensityKgM3: 2700,
    enginePowerPerKgW: 2.0e6,
    engineThrustToWeight: 0.0005,
    wasteHeatShareOfJet: 0.01,
    radiatorTempK: 340,
    tankMassPerPropKg: 0.0,
    minTechLevel: 0.58,
    requiredAtoms: ['Al', 'C'],
    surfaceCapable: false,
    propellantless: true,
    imagined: false,
  },
  {
    id: 'nuclear-pulse',
    name: 'pulsed nuclear pusher-plate drive',
    seaExhaustMs: 25000,
    vacExhaustMs: 42000,
    propellantDensityKgM3: 4500,
    enginePowerPerKgW: 2.5e6,
    engineThrustToWeight: 18,
    wasteHeatShareOfJet: 0.015,
    radiatorTempK: 1100,
    tankMassPerPropKg: 0.03,
    minTechLevel: 0.6,
    requiredAtoms: ['Fe'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'fusion-torch',
    name: 'magnetic-nozzle deuterium-helium fusion torch',
    seaExhaustMs: 0,
    vacExhaustMs: 3.5e5,
    propellantDensityKgM3: 140,
    enginePowerPerKgW: 2.2e6,
    engineThrustToWeight: 1.8,
    wasteHeatShareOfJet: 0.012,
    radiatorTempK: 1550,
    tankMassPerPropKg: 0.05,
    minTechLevel: 0.74,
    requiredAtoms: ['H', 'He'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  // source: src/makers/made/core/src/craft/ship.rs late-era inertial-confinement fusion torch (y > 2180: ve=1e7, alpha=6e7, hot=0.0006, rho=190)
  {
    id: 'interstellar-fusion',
    name: 'inertial-confinement deuterium-helium-3 star drive',
    seaExhaustMs: 0,
    vacExhaustMs: 1.0e7,
    propellantDensityKgM3: 190,
    enginePowerPerKgW: 6.0e7,
    engineThrustToWeight: 2.5,
    wasteHeatShareOfJet: 0.0006,
    radiatorTempK: 1900,
    tankMassPerPropKg: 0.025,
    minTechLevel: 0.86,
    requiredAtoms: ['H', 'He'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  // source: src/makers/made/core/src/craft/ship.rs home-beamed dielectric light sail (take=1e-5, push up to 20 m/s2)
  {
    id: 'laser-beam-sail',
    name: 'home-beamed light sail with magnetic brake',
    seaExhaustMs: 0,
    vacExhaustMs: LIGHT_SPEED_MS,
    propellantDensityKgM3: 2700,
    enginePowerPerKgW: 5.0e8,
    engineThrustToWeight: 6.0,
    wasteHeatShareOfJet: 0.0001,
    radiatorTempK: 1400,
    tankMassPerPropKg: 0.0,
    minTechLevel: 0.82,
    requiredAtoms: ['Al', 'C'],
    surfaceCapable: false,
    propellantless: true,
    imagined: false,
  },
  // source: src/makers/made/core/src/craft/ship.rs antimatter drive (ve=1e8, alpha=2e8, hot=0.0016, rho=71)
  {
    id: 'antimatter-pion',
    name: 'magnetic-nozzle matter-antimatter torch',
    seaExhaustMs: 0,
    vacExhaustMs: 1.0e8,
    propellantDensityKgM3: 71,
    enginePowerPerKgW: 2.0e8,
    engineThrustToWeight: 3.5,
    wasteHeatShareOfJet: 0.0016,
    radiatorTempK: 2100,
    tankMassPerPropKg: 0.04,
    minTechLevel: 0.92,
    requiredAtoms: ['H'],
    surfaceCapable: false,
    propellantless: false,
    imagined: false,
  },
  {
    id: 'rule-bent',
    name: 'reactionless field shell drive',
    seaExhaustMs: LIGHT_SPEED_MS,
    vacExhaustMs: LIGHT_SPEED_MS,
    propellantDensityKgM3: 2500,
    enginePowerPerKgW: 1e7,
    engineThrustToWeight: 50,
    wasteHeatShareOfJet: 0.001,
    radiatorTempK: 900,
    tankMassPerPropKg: 0.0,
    minTechLevel: 0.97,
    requiredAtoms: [],
    surfaceCapable: true,
    propellantless: true,
    imagined: true,
    brokenRule: 'momentum is exchanged directly with local spacetime curvature without reaction propellant',
  },
];

export function findDriveSpec(id: DriveKind): DriveSpec {
  return DRIVE_SPECS.find(d => d.id === id) ?? DRIVE_SPECS[5]!;
}

export function driveForSpeed(drives: readonly DriveSpec[], deltaVMs: MetersPerSecond): DriveSpec | undefined {
  const byExhaust = drives.filter(d => !d.propellantless).sort((a, b) => a.vacExhaustMs - b.vacExhaustMs);
  return byExhaust.find(d => d.vacExhaustMs * MOST_MASS_LOG >= deltaVMs) ?? byExhaust.at(-1);
}
// source: OURS, no more than six parts in seven of a ship is fuel
const MOST_MASS_LOG = 1.9;

export function availableDrivesFor(
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
  surfaceLaunch: boolean,
): readonly DriveSpec[] {
  const list = DRIVE_SPECS.filter(
    d =>
      d.minTechLevel <= techLevel &&
      (!d.imagined || allowImagined) &&
      (!surfaceLaunch || d.surfaceCapable) &&
      elementsProvideAtoms(elements, d.requiredAtoms),
  );
  if (list.length > 0) return list;
  return [DRIVE_SPECS[0]!];
}

// source: Kopp & Lean 2011, sunlight at Earth
const SUNLIGHT_WM2 = 1361;

export interface RocketTaskAsk {
  readonly payloadKg: Kilograms;
  readonly deltaVMs: MetersPerSecond;
  readonly burnDurationS: Seconds;
  readonly surfaceGravityMs2: number;
  readonly surfaceLaunch: boolean;
  readonly sinkTempK: Kelvin;
  readonly hullTechFactor: number;
  readonly radiatorKgPerM2: number;
  readonly stages: number;
  readonly starFluxWm2?: number;
}

export interface SolvedRocketBudget {
  readonly driveId: DriveKind;
  readonly stages: number;
  readonly payloadKg: Kilograms;
  readonly dryMassKg: Kilograms;
  readonly propellantMassKg: Kilograms;
  readonly startMassKg: Kilograms;
  readonly massRatio: number;
  readonly tankVolumeM3: CubicMetres;
  readonly engineMassKg: Kilograms;
  readonly tankMassKg: Kilograms;
  readonly thrustN: Newtons;
  readonly exhaustVelocityMs: MetersPerSecond;
  readonly deliveredMomentumNs: number;
  readonly jetPowerW: Watts;
  readonly wasteHeatW: Watts;
  readonly radiatorAreaM2: SquareMetres;
  readonly radiatorTempK: Kelvin;
}

// source: Tsiolkovsky 1903 rocket equation deltaV = ve * ln(m0 / mdry) and Stefan-Boltzmann radiator sizing
export function solveRocketBudget(
  drive: DriveSpec,
  ask: RocketTaskAsk,
  allowImagined: boolean,
): Result<SolvedRocketBudget, SpaceWorkFault> {
  if (drive.imagined && !allowImagined) {
    return failed({
      kind: 'imagined-disabled',
      id: drive.id,
      brokenRule: drive.brokenRule ?? 'imagined drive',
    });
  }
  if (ask.deltaVMs < 0 || !Number.isFinite(ask.deltaVMs)) {
    return failed({ kind: 'invalid-parameter', name: 'deltaVMs', value: ask.deltaVMs });
  }
  if (ask.payloadKg <= 0 || !Number.isFinite(ask.payloadKg)) {
    return failed({ kind: 'invalid-parameter', name: 'payloadKg', value: ask.payloadKg });
  }
  const exhaustMs = ask.surfaceLaunch && drive.seaExhaustMs > 0
    ? 0.35 * drive.seaExhaustMs + 0.65 * drive.vacExhaustMs
    : drive.vacExhaustMs;
  if (exhaustMs <= 0) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: 0,
      massRatio: Infinity,
    });
  }

  const radiatorK = Math.max(drive.radiatorTempK, ask.sinkTempK + 45);
  const oneFaceFluxWm2 = RADIATOR_EMISSIVITY * STEFAN_BOLTZMANN * (radiatorK ** 4 - ask.sinkTempK ** 4);
  if (oneFaceFluxWm2 <= 0) {
    return failed({ kind: 'sink-too-warm', radiatorK, sinkK: ask.sinkTempK });
  }

  const burnS = Math.max(10, ask.burnDurationS);
  if (drive.propellantless) {
    const accelMs2 = ask.deltaVMs / burnS;
    const push = Math.max(accelMs2, ask.surfaceLaunch ? 1.3 * ask.surfaceGravityMs2 : 1e-5);
    // source: McInnes 1999, Solar Sailing: 2 F / c on a mirror that sends back 0.9 of the light; a film of 4 g/m2 with its booms
    const ownPush = drive.id === 'solar-sail' ? (2 * 0.9 * (ask.starFluxWm2 ?? SUNLIGHT_WM2)) / LIGHT_SPEED_MS / 0.004 : drive.engineThrustToWeight * STANDARD_GRAVITY_MS2;
    if (push >= ownPush) {
      return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
    }
    const dryMassKg = (1.04 * ask.payloadKg) / (1 - push / ownPush);
    const thrustN = dryMassKg * push, engineMassKg = thrustN / ownPush, wasteHeatW = 0, radiatorAreaM2 = 0;
    if (!Number.isFinite(dryMassKg) || dryMassKg > ask.payloadKg * 1e5) {
      return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
    }
    return succeeded({
      driveId: drive.id,
      stages: 1,
      payloadKg: ask.payloadKg,
      dryMassKg,
      propellantMassKg: 0,
      startMassKg: dryMassKg,
      massRatio: 1,
      tankVolumeM3: 0,
      engineMassKg,
      tankMassKg: 0,
      thrustN,
      exhaustVelocityMs: exhaustMs,
      deliveredMomentumNs: thrustN * burnS,
      jetPowerW: 0.5 * thrustN * LIGHT_SPEED_MS,
      wasteHeatW,
      radiatorAreaM2,
      radiatorTempK: radiatorK,
    });
  }

  const stageCount = Math.max(1, Math.min(4, Math.round(ask.stages)));
  if (ask.deltaVMs >= LIGHT_SPEED_MS) return failed({ kind: 'cannot-close-rocket', deltaVMs: ask.deltaVMs, exhaustVelocityMs: exhaustMs, massRatio: Infinity });
  // source: Ackeret 1946: near light speed ln(m0 / m1) = c / ve * artanh(deltaV / c)
  const wholeExponent = (LIGHT_SPEED_MS * Math.atanh(ask.deltaVMs / LIGHT_SPEED_MS)) / exhaustMs;
  const stageExponent = wholeExponent / stageCount;
  if (stageExponent > 11) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: exhaustMs,
      massRatio: Math.exp(wholeExponent),
    });
  }
  const stageRatio = Math.exp(stageExponent);
  const tankFactor = drive.tankMassPerPropKg * ask.hullTechFactor;

  let upperMassKg = ask.payloadKg;
  let totalPropKg = 0;
  let totalDryStructKg = 0;
  let totalTankKg = 0;
  let totalEngineKg = 0;
  let totalRadiatorM2 = 0;
  let firstStageThrustN = 0;
  let peakJetPowerW = 0;
  let peakWasteHeatW = 0;

  for (let stageIdx = stageCount - 1; stageIdx >= 0; stageIdx--) {
    const isFirst = stageIdx === 0;
    const stageBurnS = burnS / stageCount;
    let stageDryOnlyKg = upperMassKg * 0.12;
    let stagePropKg = 0;
    let stageTankKg = 0;
    let stageEngineKg = 0;
    let stageRadM2 = 0;
    let stageThrustN = 0;
    let stageJetW = 0;
    let stageHeatW = 0;

    for (let iter = 0; iter < 80; iter++) {
      const stageFinalKg = upperMassKg + stageDryOnlyKg;
      stagePropKg = stageFinalKg * (stageRatio - 1);
      const stageStartKg = stageFinalKg + stagePropKg;
      const minSurfaceThrustN = ask.surfaceLaunch && isFirst ? 1.32 * stageStartKg * ask.surfaceGravityMs2 : 0;
      const burnThrustN = (stagePropKg * exhaustMs) / stageBurnS;
      stageThrustN = Math.max(burnThrustN, minSurfaceThrustN);
      stageJetW = 0.5 * stageThrustN * exhaustMs;
      stageEngineKg = Math.max(
        stageJetW / drive.enginePowerPerKgW,
        stageThrustN / (drive.engineThrustToWeight * STANDARD_GRAVITY_MS2),
      );
      stageHeatW = stageJetW * drive.wasteHeatShareOfJet;
      stageRadM2 = stageHeatW / (2 * oneFaceFluxWm2);
      stageTankKg = stagePropKg * tankFactor;
      const frameKg = 0.02 * (upperMassKg + stagePropKg) * ask.hullTechFactor;
      const wantedDryKg = stageTankKg + stageEngineKg * 1.35 + stageRadM2 * ask.radiatorKgPerM2 + frameKg;
      if (!Number.isFinite(wantedDryKg) || wantedDryKg > ask.payloadKg * 1e5) {
        return failed({
          kind: 'cannot-close-rocket',
          deltaVMs: ask.deltaVMs,
          exhaustVelocityMs: exhaustMs,
          massRatio: Math.exp(wholeExponent),
        });
      }
      stageDryOnlyKg = 0.5 * (stageDryOnlyKg + wantedDryKg);
    }

    const stageStartKg = upperMassKg + stageDryOnlyKg + stagePropKg;
    if (ask.surfaceLaunch && isFirst && stageThrustN < stageStartKg * ask.surfaceGravityMs2 * 1.05) {
      return failed({
        kind: 'insufficient-thrust',
        thrustN: stageThrustN,
        weightN: stageStartKg * ask.surfaceGravityMs2,
      });
    }
    if (isFirst) firstStageThrustN = stageThrustN;
    if (stageJetW > peakJetPowerW) peakJetPowerW = stageJetW;
    if (stageHeatW > peakWasteHeatW) peakWasteHeatW = stageHeatW;

    totalPropKg += stagePropKg;
    totalDryStructKg += stageDryOnlyKg;
    totalTankKg += stageTankKg;
    totalEngineKg += stageEngineKg;
    totalRadiatorM2 += stageRadM2;
    upperMassKg = stageStartKg;
  }

  const totalDryKg = ask.payloadKg + totalDryStructKg;
  const startMassKg = totalDryKg + totalPropKg;
  // source: Tsiolkovsky effective single-stage mass ratio when staging = exp(deltaV / ve)
  const effectiveRatio = stageCount === 1 ? startMassKg / totalDryKg : Math.exp(wholeExponent);
  if (startMassKg / ask.payloadKg > 2500) {
    return failed({
      kind: 'cannot-close-rocket',
      deltaVMs: ask.deltaVMs,
      exhaustVelocityMs: exhaustMs,
      massRatio: startMassKg / ask.payloadKg,
    });
  }
  // source: src/kinds/space-ship/work.ts 0.96 tank ullage packing factor
  const tankVolumeM3 = totalPropKg / (drive.propellantDensityKgM3 * 0.96);

  return succeeded({
    driveId: drive.id,
    stages: stageCount,
    payloadKg: ask.payloadKg,
    dryMassKg: totalDryKg,
    propellantMassKg: totalPropKg,
    startMassKg,
    massRatio: effectiveRatio,
    tankVolumeM3,
    engineMassKg: totalEngineKg,
    tankMassKg: totalTankKg,
    thrustN: firstStageThrustN,
    exhaustVelocityMs: exhaustMs,
    deliveredMomentumNs: totalPropKg * exhaustMs,
    jetPowerW: peakJetPowerW,
    wasteHeatW: peakWasteHeatW,
    radiatorAreaM2: totalRadiatorM2,
    radiatorTempK: radiatorK,
  });
}
