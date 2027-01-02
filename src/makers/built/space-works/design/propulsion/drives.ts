import { broken } from '../../../../../core/result';
import type { Atom, Inventory } from '../../../../../universe/elements';
import { elementsProvideAtoms } from '../materials';
import {
  LIGHT_SPEED_MS,
  STANDARD_GRAVITY_MS2,
  type Kelvin,
  type MetersPerSecond,
  type Ratio,
} from '../../units';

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
  readonly preferBelowMps?: number;
  readonly film?: { readonly reflectedShare: number; readonly kgM2: number; readonly accelerationAtSunMS2: number };
  readonly beamAccelerationMS2?: number;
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
  readonly energySource: 'propellant' | 'reactor' | 'electricity' | 'light' | 'imagined';
  readonly surfaceCapable: boolean;
  readonly propellantless: boolean;
  readonly imagined: boolean;
  readonly brokenRule?: string;
}

// source: src/makers/built/made/rust/src/craft/size.rs FUELS and src/kinds/built/space-ship/work.ts JET=8900, ALPHA=9e5, LOST=0.002
export const DRIVE_SPECS: readonly DriveSpec[] = [
  {
    id: 'alcohol-lox',
    energySource: 'propellant',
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
    energySource: 'propellant',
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
    energySource: 'propellant',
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
    energySource: 'propellant',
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
    energySource: 'propellant',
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
    energySource: 'propellant',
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
    energySource: 'electricity',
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
    energySource: 'reactor',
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
  // source: src/makers/built/made/rust/src/craft/ships/ship.rs solar sail film 0.004 kg/m2 under 1 AU sunlight (~2.2e-3 m/s2 unloaded)
  {
    id: 'solar-sail', film: { reflectedShare: 0.9, kgM2: 0.004, accelerationAtSunMS2: 3e-4 },
    energySource: 'light',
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
    energySource: 'reactor',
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
    id: 'fusion-torch', preferBelowMps: 1e6,
    energySource: 'reactor',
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
  // source: src/makers/built/made/rust/src/craft/ships/ship.rs late-era inertial-confinement fusion torch (y > 2180: ve=1e7, alpha=6e7, hot=0.0006, rho=190)
  {
    id: 'interstellar-fusion',
    energySource: 'reactor',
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
  // source: src/makers/built/made/rust/src/craft/ships/ship.rs home-beamed dielectric light sail (take=1e-5, push up to 20 m/s2)
  {
    id: 'laser-beam-sail', beamAccelerationMS2: 25,
    energySource: 'light',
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
  // source: src/makers/built/made/rust/src/craft/ships/ship.rs antimatter drive (ve=1e8, alpha=2e8, hot=0.0016, rho=71)
  {
    id: 'antimatter-pion',
    energySource: 'imagined',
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
    energySource: 'imagined',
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

// source: OURS, no more than six parts in seven of a ship is fuel
const MOST_MASS_LOG = 1.9;

export function findDriveSpec(id: DriveKind): DriveSpec {
  return DRIVE_SPECS.find(d => d.id === id) ?? broken('Missing drive record ' + id);
}

export function driveForSpeed(drives: readonly DriveSpec[], deltaVMs: MetersPerSecond): DriveSpec | undefined {
  const byExhaust = drives.filter(d => !d.propellantless).sort((a, b) => a.vacExhaustMs - b.vacExhaustMs);
  return byExhaust.find(d => d.vacExhaustMs * MOST_MASS_LOG >= deltaVMs) ?? byExhaust.at(-1);
}

export function availableDrivesFor(
  techLevel: Ratio,
  elements: Inventory | undefined,
  allowImagined: boolean,
  surfaceLaunch: boolean,
): readonly DriveSpec[] {
  return DRIVE_SPECS.filter(
    d =>
      d.minTechLevel <= techLevel &&
      (!d.imagined || allowImagined) &&
      (!surfaceLaunch || d.surfaceCapable) &&
      elementsProvideAtoms(elements, d.requiredAtoms),
  );
}
