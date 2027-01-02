import { attempt, attemptSteps, failed, succeeded } from '../../../../core/result';
import { WATER_VAPOUR } from '../../../../core/physics/matter/vapour';
import { phaseAnglesRad, skyBandsUm } from './bands';
import { withStrengths } from '../../volume/air/record';
import { dropPhaseSteps } from './drops';
import type { Answer } from '../../../../universe/address/faces';
import type { AirKept, AirLamp, AirSweep, DropSizes, SolveAsk } from '../../../../universe/systems/air/gives';

export interface AirPackInput {
  readonly opticalProfile: Float32Array;
  readonly lamps: readonly AirLamp[];
  readonly nightWm2SrUm?: readonly number[];
  readonly radiusUm?: number;
  readonly variance?: number;
  readonly refractiveIndex?: number;
  readonly includeIce?: boolean;
  readonly includeRain?: boolean;
  readonly first?: boolean;
  readonly kept?: AirKept;
}

// source: sky-light/inputs.py, drop and rain Mie quadrature.
export const dropSizes = ({ radiusUm = 9, variance = 0.06, refractiveIndex = WATER_VAPOUR.refractiveIndex }: Pick<AirPackInput, 'radiusUm' | 'variance' | 'refractiveIndex'>): DropSizes => ({ radiusUm, variance, samples: 240, refractiveIndex });
export const rainSizes = ({ refractiveIndex = WATER_VAPOUR.refractiveIndex }: Pick<AirPackInput, 'refractiveIndex'>): DropSizes => ({ radiusUm: 320, variance: 0.02, samples: 64, refractiveIndex });

const ROWS = 96;
// source: measured on a wet world, sun at 44 and 3 degrees: 10 nodes and 3 angles give each ray within 4 % and the sky on the ground within 1.5 % in some 0.8 s instead of 4 to 5
const stepsOf = (first?: boolean): readonly [nodes: number, angles: number] => first ? [10, 3] : [24, 6];
// source: OURS, an air that stands until the whole one is there mixes an eighth of the drops
const mixOf = (sizes: DropSizes, first?: boolean): DropSizes => first ? { ...sizes, samples: sizes.samples >> 3 } : sizes;
const GAS = 0, DROP = 1, RAIN = 3, KEPT = 5;

const invalid = (says: string): Answer<never> => failed({ kind: 'outside-law', law: 'sky light', says });

export interface AirCore {
  memory: WebAssembly.Memory;
  room(n: number): number;
  light_table(kind: number): number;
  air_room?(words: number): number;
  air_ice?(radiusRad: number, samples: number): number;
  air_begin?(nodes: number, angles: number, order: number, rows: number): number;
  air_keep?(index: number): number;
  air_step?(): number;
  air_close?(): number;
  air_ptr?(): number;
  air_pack?(index: number): number;
}

function putTable(core: AirCore, kind: number, data: Float32Array): Answer<void> {
  const at = core.room(data.length);
  new Float32Array(core.memory.buffer, at, data.length).set(data);
  const status = core.light_table(kind);
  return status < 0
    ? invalid(`Optical table ${kind} failed validation (${status}).`)
    : succeeded(undefined);
}

function* sweptSteps({ air_begin, air_step, air_close }: Required<Pick<AirCore, 'air_begin' | 'air_step' | 'air_close'>>, profile: Float32Array, first?: boolean): Generator<void, Answer<number>> {
  // source: planet-air section 4, second order for molecular scattering, fourth for haze.
  const scatterers = new Uint32Array(profile.buffer, profile.byteOffset, 6)[3]!;
  const begun = air_begin(...stepsOf(first), scatterers <= 1 ? 2 : 4, ROWS);
  if (begun < 0) return invalid(`Could not start the atmosphere (${begun}).`);
  do yield; while (air_step() > 0);
  const index = air_close();
  return index < 0 ? invalid(`Could not solve atmosphere harmonics (${index}).`) : succeeded(index);
}

// source: OURS, two airs whose heights and suns stand alike differ in what stands at them alone
function mixed(solved: AirKept['solved']): Float32Array {
  const [first, second] = solved;
  if (!second || second.words.length !== first!.words.length) return solved.reduce((a, b) => b.share > a.share ? b : a).words;
  return first!.words.map((word, i) => word === second.words[i] ? word : first!.share * word + second.share * second.words[i]!);
}

export function* keptAirSteps(core: AirCore, { profile, radiusRad }: SolveAsk): Generator<void, Answer<Float32Array>> {
  const { air_room, air_ptr, air_keep, air_begin, air_step, air_close } = core;
  if (!air_room || !air_ptr || !air_keep || !air_begin || !air_step || !air_close) return failed({ kind: 'part-not-in-yet', what: 'solved air of the weather maker' });
  const built = yield* attemptSteps((function* (): Generator<void, Answer<Float32Array>> {
    const gas = putTable(core, GAS, profile);
    if (!gas.ok) return gas;
    const drop = putTable(core, DROP, new Float32Array(4 * (1 + phaseAnglesRad.length)).fill(1));
    if (!drop.ok) return drop;
    const overhead = [0, 0, 1, radiusRad, 1, 1, 1, 1];
    new Float32Array(core.memory.buffer, air_room(overhead.length), overhead.length).set(overhead);
    const closed = yield* sweptSteps({ air_begin, air_step, air_close }, profile);
    if (!closed.ok) return closed;
    const words = air_keep(closed.value);
    return words > 0 ? succeeded(new Float32Array(core.memory.buffer, air_ptr(), words).slice()) : invalid(`Could not keep the solved air (${words}).`);
  })(), why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  return built.ok ? built.value : built;
}

export function* solveAirSteps(core: AirCore, input: AirPackInput): Generator<void, Answer<{ index: number; sky: AirSweep }>> {
  const { air_room, air_ptr, air_pack, air_begin, air_step, air_close, air_ice } = core;
  if (!air_room || !air_ptr || !air_pack || !air_begin || !air_step || !air_close || !air_ice) {
    return failed({ kind: 'part-not-in-yet', what: 'air table packer in weather maker' });
  }
  if (input.lamps.length === 0) {
    return invalid('Provide at least one lamp to solve the atmosphere.');
  }
  const built = yield* attemptSteps((function* (): Generator<void, Answer<{ index: number; sky: AirSweep }>> {
    const radiusRad = input.lamps[0]!.radiusRad;
    const { kept } = input, gas = putTable(core, GAS, input.opticalProfile);
    if (!gas.ok) return gas;
    const drop = putTable(core, DROP, kept?.drop ?? (yield* dropPhaseSteps(mixOf(dropSizes(input), input.first), radiusRad)));
    if (!drop.ok) return drop;
    if (input.includeIce !== false && !input.first) {
      const length = 4 * (phaseAnglesRad.length + 1);
      const at = air_room(length);
      new Float32Array(core.memory.buffer, at, length).set(skyBandsUm);
      // source: air.test.ts resolves the 22 degree ice halo with 65536 prism paths.
      if (air_ice(radiusRad, 65536) < 0) return invalid('Could not compute crystal phase table.');
      yield;
    }
    if (input.includeRain !== false) {
      const rain = putTable(core, RAIN, kept?.rain ?? (yield* dropPhaseSteps(mixOf(rainSizes(input), input.first), radiusRad)));
      if (!rain.ok) return rain;
    }
    if (kept) {
      const solved = putTable(core, KEPT, mixed(kept.solved));
      if (!solved.ok) return solved;
    }
    const beams = input.lamps.flatMap(lamp => [...lamp.eastNorthUp, lamp.radiusRad, ...lamp.fluxWm2Um]);
    if (input.nightWm2SrUm && input.nightWm2SrUm.length === 4) beams.push(...input.nightWm2SrUm);
    const start = air_room(beams.length);
    new Float32Array(core.memory.buffer, start, beams.length).set(beams);
    const closed = yield* sweptSteps({ air_begin, air_step, air_close }, input.opticalProfile, input.first);
    if (!closed.ok) return closed;
    const index = closed.value, stats = new Float32Array(core.memory.buffer, start, 2);
    return succeeded({ index, sky: { sweeps: stats[0]!, residual: stats[1]! } });
  })(), why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  return built.ok ? built.value : built;
}

export function packedAir(core: AirCore, index: number): Answer<Float32Array> {
  const { air_ptr, air_pack } = core;
  if (!air_ptr || !air_pack) return failed({ kind: 'part-not-in-yet', what: 'air table packer in weather maker' });
  const built = attempt((): Answer<Float32Array> => {
    const words = air_pack(index);
    if (words <= 0) return invalid(`Could not pack atmosphere tables (${words}).`);
    const ptr = air_ptr();
    return succeeded(withStrengths(new Float32Array(core.memory.buffer, ptr, words).slice()));
  }, why => ({ kind: 'not-loaded' as const, face: 'air', why: String(why) }));
  return built.ok ? built.value : built;
}
