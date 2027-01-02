import { failed, succeeded, type Result } from '../../../core/result';
import { seconds, YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Inventory } from '../../../universe/elements';
import { waterHydrogen } from '../../../universe/systems/orbits/condensation';
import { escapedShare } from '../../../universe/systems/air/escape';
import { oxygenHistory } from '../../../universe/systems/air/oxygen';
import { EARTH_KG, EARTH_M, type Make } from '../../../universe/systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import { seaAir, type Gases } from '../../../universe/systems/air/sea';
import { seawater, type SeaSolution } from '../../../universe/systems/air/seawater';
import type { WorldState } from '../../cosmos/interiors/past/record';

export const CHEMISTRY_STAGES = ['magma', 'steam', 'anoxic', 'oxygenating', 'oxic', 'iced', 'frozen', 'dry', 'airless', 'envelope'] as const;
export type ChemistryStage = typeof CHEMISTRY_STAGES[number];

export type ChemistryTimeError = { readonly kind: 'before-formation'; readonly ageGyr: number };

export interface ChemistryTimeInput {
  readonly worldSeed: number;
  readonly make: Make;
  readonly massKg: number;
  readonly radiusM: number;
  readonly recordAgeGyr: number;
  readonly recordWarmthK: number;
  readonly recordPressurePa: number;
  readonly recordFluxEarth: number;
  readonly hostMassSuns: number;
  readonly gases: Gases;
  readonly crust: Inventory;
  readonly mantle: Inventory;
  readonly sea: Inventory;
}

export interface AirSeaState {
  readonly ageGyr: number;
  readonly stage: ChemistryStage;
  readonly temperatureK: number;
  readonly fluxEarth: number;
  readonly pressurePa: number;
  readonly steamPa: number;
  readonly gases: Gases;
  readonly outgassingKgYr: number;
  readonly crust: Inventory;
  readonly sea?: { readonly inventory: Inventory; readonly solution: SeaSolution };
  readonly why: string;
}

const WHY: Record<ChemistryStage, string> = {
  magma: 'its rock is still molten from its making and all its water is steam',
  steam: 'its star is too bright for a sea, so its water stands in the air as steam',
  anoxic: 'its sea takes up all oxygen, so iron stays dissolved',
  oxygenating: 'life makes more oxygen than its rock and sea take up',
  oxic: 'life has filled what takes oxygen up, and its air keeps it',
  iced: 'its sea lies under ice from pole to pole',
  frozen: 'it is so cold that its air lies partly on the ground as frost',
  dry: 'no sea stands on it that could take its gas up',
  airless: 'its pull is too weak, or its starlight too strong, to hold air',
  envelope: 'it kept the hydrogen and helium of the disc it was born in',
};

export function ageAtMomentGyr(recordAgeGyr: number, moment: Moment): number {
  return recordAgeGyr + seconds(moment) / (1e9 * YEAR_S);
}

// source: Gough 1981, Solar Physics 74, 21, main-sequence brightening, with a lifetime of 10 Gyr M^-2.5
export function stellarLuminosityFactor(ageGyr: number, recordAgeGyr: number, hostMassSuns: number): number {
  const lifetimeGyr = Math.min(1000, 10 * hostMassSuns ** -2.5);
  const scaleGyr = Math.min(4.6, 0.46 * lifetimeGyr);
  const luminosityAt = (t: number) => 1 / (1 + 0.4 * (1 - Math.min(t, lifetimeGyr) / scaleGyr));
  return luminosityAt(ageGyr) / luminosityAt(recordAgeGyr);
}

// source: volcanic CO2 of the Earth, 3e11 kg a year (Marty & Tolstikhin 1998), with heat falling as t^-0.7 (prior)
const HEAT_FALL = 0.7;
const outgassing = (massEarth: number, ageGyr: number) => 3e11 * massEarth * (Math.max(ageGyr, 0.04) / 4.5) ** -HEAT_FALL;

// source: air given out up to now, the integral of t^-0.7, less what the star's hard light took (escape.ts)
function airShare(input: ChemistryTimeInput, ageGyr: number): number {
  const mass = input.massKg / EARTH_KG, radius = input.radiusM / EARTH_M;
  const keptAt = (t: number) => 1 - Math.min(0.99, escapedShare(mass, radius, input.recordFluxEarth, t));
  const born = Math.max(ageGyr, 1e-3), now = Math.max(input.recordAgeGyr, 1e-3);
  return (born / now) ** (1 - HEAT_FALL) * keptAt(born) / keptAt(now);
}

function beforeLeaching({ crust, mantle, sea }: ChemistryTimeInput) {
  const water = { ...sea }, rock = { ...crust }, deep = { ...mantle };
  for (const e of ['Na', 'Cl', 'Ca', 'Mg', 'S', 'Fe', 'rest'] as const) { rock[e] += sea[e]; water[e] = 0; }
  water.C = 0;
  deep.C += sea.C;
  water.O = sea.H * (1 - waterHydrogen) / waterHydrogen;
  deep.O += sea.O - water.O;
  return { water, rock, deep };
}

// source: critical point of water, 647 K (Wagner & Pruss 2002); 235 K as `wet` of makers/land/planet-sites/living/record.ts has it
const NO_SEA_ABOVE_K = 647, OPEN_SEA_ABOVE_K = 235;
// source: surface of a magma ocean, some 1500 K, cooling in 15 Myr (Elkins-Tanton 2012); molten rock above 1300 K
const MAGMA_K = 1500, MAGMA_GYR = 0.015, SOLID_UNDER_K = 450;

export function airSeaAtMoment(input: ChemistryTimeInput, moment: Moment, dated?: WorldState): Result<AirSeaState, ChemistryTimeError> {
  const ageGyr = dated?.ageGyr ?? ageAtMomentGyr(input.recordAgeGyr, moment);
  if (ageGyr < 0) return failed({ kind: 'before-formation', ageGyr });

  const massEarth = input.massKg / EARTH_KG, brighter = stellarLuminosityFactor(ageGyr, input.recordAgeGyr, input.hostMassSuns);
  const fluxEarth = dated ? dated.lightWm2 / 1361 : input.recordFluxEarth * brighter;
  const magmaK = massEarth > 0.01 ? MAGMA_K * Math.exp(-ageGyr / MAGMA_GYR) : 0;
  const temperatureK = dated?.warmthK ?? input.recordWarmthK * brighter ** 0.25 + magmaK;
  const make = dated?.surface ?? input.make;
  const envelope = make === 'giant' || make === 'neptune';
  const pressurePa = dated?.airPa ?? (envelope ? 0 : input.recordPressurePa * airShare(input, ageGyr));
  const wet = dated ? dated.sea === 'liquid' : input.make === 'sea';
  const gases = wet ? seaAir({ world: input.worldSeed, light: fluxEarth }, ageGyr).gases : input.gases;
  const base = {
    ageGyr, temperatureK, fluxEarth, pressurePa, gases, steamPa: 0, crust: input.crust,
    outgassingKgYr: envelope ? 0 : outgassing(massEarth, ageGyr),
  };
  const told = (stage: ChemistryStage, more: Partial<AirSeaState> = {}) => succeeded({ ...base, stage, why: WHY[stage], ...more });

  if (envelope) return told('envelope');
  const { water, rock, deep } = beforeLeaching(input);
  const steamPa = G * input.massKg / input.radiusM ** 2 * (water.H + water.O) * input.massKg / (4 * Math.PI * input.radiusM ** 2);
  if (dated ? dated.warmthK > MAGMA_K : magmaK > SOLID_UNDER_K) return told('magma', { steamPa, crust: rock });
  if (!(pressurePa > 1)) return told('airless');
  if (dated ? dated.sea === 'vapour' : wet && temperatureK > NO_SEA_ABOVE_K) return told('steam', { steamPa, crust: rock });
  if (!wet) return told(temperatureK < 150 ? 'frozen' : 'dry');

  const ocean = seawater(water, rock, deep, gases, pressurePa, temperatureK, ageGyr);
  if (!ocean) return told('dry');
  const { up, o2 } = oxygenHistory(input.worldSeed, ageGyr);
  const stage = temperatureK < OPEN_SEA_ABOVE_K ? 'iced' : up >= 1 ? 'oxic' : o2 > 0 ? 'oxygenating' : 'anoxic';
  return told(stage, { crust: ocean.crust, sea: { inventory: ocean.sea, solution: ocean.solution } });
}
