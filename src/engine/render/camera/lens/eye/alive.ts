import type { CandelaPerM2, Millimetres, Seconds, UnitInterval } from '../../../../../core/units';
import { ratingOf, squintFor, veilOf, type LampFelt } from './discomfort';
import { lidCurve } from './margins';
import { eyeAt, lidDuringBlink } from './motion';
import { cone_gone, rod_gone } from './pigment.twin';
import { CALM_EYE, type EyeRecord, type EyeState } from './record';
import { pupilDiameterMm } from './vision';

export interface LightAtEye {
  readonly fieldCdM2: CandelaPerM2;
  readonly usualCdM2: CandelaPerM2;
  readonly rodShare: number;
  readonly lamps: readonly LampFelt[];
}

export interface EyeLife {
  readonly momentS: Seconds;
  readonly settledAtS: Seconds;
  readonly pupilMm: Millimetres;
  readonly squint: UnitInterval;
  readonly shut: UnitInterval;
  readonly rating: number;
  readonly startledAtS: Seconds;
  readonly coneCdM2: CandelaPerM2;
  readonly rodCdM2: CandelaPerM2;
  readonly coneGone: UnitInterval;
  readonly rodGone: UnitInterval;
  readonly past: readonly { readonly atS: Seconds; readonly lux: number }[];
}

// source: both eyes see some 60 degrees round the gaze, as in the unified pupil formula
const FIELD_SR = 0.84;
const SETTLED_AFTER_S = 5;
const STEP_S = 1 / 120;
const LONG_AGO: Seconds = -1e9;
// source: latency 220 ms and more (Longtin & Milton and later reviews); the pupil is narrow after about 1 s and wide again some 5 s later (PMC11642143), taken as three time constants each
const PUPIL_WAITS_S = 0.23, NARROWS_S = 0.33, WIDENS_S = 1.7;
// source: cones answer new light within .08 s and rods within .15 s (Pattanaik et al. 2000). How long the nerves, not the pigments, need towards the dark is an ESTIMATE
const CONE_S = { up: 0.08, down: 0.8 }, ROD_S = { up: 0.15, down: 2 };
// source: ESTIMATE within "some tenths of a second"
const LIDS_CLOSE_S = 0.12, LIDS_EASE_S = 0.5;
// source: first burst of the lid muscle 45 to 75 ms after a flash (PMC10978309). How sudden and how strong the light must be is an ESTIMATE
const BLINK_WAITS_S = 0.06, SUDDEN = 20, SUDDEN_WITHIN_S = 0.1, STARTLING_RATING = 1.5, CALM_AGAIN_S = 2;

const luxOf = ({ fieldCdM2, lamps }: LightAtEye) => fieldCdM2 * FIELD_SR + lamps.reduce((sum, { lux }) => sum + lux, 0);
const toward = (from: number, to: number, seconds: Seconds, constant: Seconds) => to + (from - to) * Math.exp(-seconds / constant);
const areaMm2 = (diameterMm: Millimetres) => (Math.PI * diameterMm * diameterMm) / 4;

export function openShare(eye: EyeRecord, state: EyeState, pupilMm: Millimetres): UnitInterval {
  const radius = pupilMm / 2;
  return eye.lids.reduce((open, lid, index) => {
    if (lid.passes[1] > 0) return open;
    const at = Math.min(1, Math.max(-1, lidCurve(eye.lids, index, state).heightMm / radius));
    return open - (Math.acos(at) - at * Math.sqrt(1 - at * at)) / Math.PI;
  }, 1);
}

function usedToCdM2(coneGone: UnitInterval, pupilMm: Millimetres): CandelaPerM2 {
  let low = -8, high = 8;
  for (let k = 0; k < 40; k++) { const middle = (low + high) / 2; if (cone_gone(0, 10 ** middle, 1e6) < coneGone) low = middle; else high = middle; }
  return 10 ** low / areaMm2(pupilMm);
}

function settled(eye: EyeRecord, light: LightAtEye, momentS: Seconds): EyeLife {
  const lux = luxOf(light), pupilMm = pupilDiameterMm(lux / FIELD_SR, eye.ageYears), trolands = (lux / FIELD_SR) * areaMm2(pupilMm);
  let rodGone = 0;
  for (let k = 0; k < 96; k++) rodGone = rod_gone(rodGone, trolands * light.rodShare, 30);
  const coneGone = cone_gone(0, trolands, 1e6), rating = ratingOf(felt(light, lux / FIELD_SR), lux / FIELD_SR);
  const usual = light.usualCdM2 + veilOf(light.lamps);
  return { momentS, settledAtS: momentS, pupilMm, squint: squintFor(rating), shut: 0, rating, startledAtS: LONG_AGO, coneCdM2: usual, rodCdM2: usual * light.rodShare, coneGone, rodGone, past: [{ atS: momentS, lux }] };
}

// source: ESTIMATE: the wide field is felt as one source 10 degrees from the gaze, for what it has beyond three times the light the eye is used to
const felt = ({ fieldCdM2, lamps }: LightAtEye, used: CandelaPerM2): readonly LampFelt[] =>
  [...lamps, { lux: Math.max(0, fieldCdM2 - 3 * used) * FIELD_SR, fromGazeDeg: 10 }];

export function eyeLives(eye: EyeRecord, before: EyeLife | undefined, light: LightAtEye, momentS: Seconds, speed: number): EyeLife {
  if (!before || momentS < before.momentS || (momentS - before.momentS) > SETTLED_AFTER_S) return settled(eye, light, momentS);
  const steps = Math.min(600, Math.max(1, Math.ceil((momentS - before.momentS) / STEP_S))), seconds = (momentS - before.momentS) / steps;
  let life = before;
  for (let k = 0; k < steps && seconds > 0; k++) life = oneStep(eye, life, light, life.momentS + seconds, seconds, speed);
  return { ...life, momentS };
}

// source: the pupil is never at rest (hippus); its size and pace here are ESTIMATES
export const pupilSeenMm = ({ pupilMm, momentS }: EyeLife): Millimetres => pupilMm + 0.08 * Math.sin(1.55 * momentS) + 0.04 * Math.cos(0.62 * momentS + 0.8);

const lidsOf = (eye: EyeRecord, life: EyeLife, momentS: Seconds): EyeState =>
  eyeAt(eye, { ...CALM_EYE, squint: life.squint, shut: Math.max(0, lidDuringBlink(momentS - life.startledAtS)), blinks: true, momentS });

export const stateOf = (eye: EyeRecord, life: EyeLife): EyeState => ({ ...lidsOf(eye, life, life.momentS), blinks: false });

function oneStep(eye: EyeRecord, life: EyeLife, light: LightAtEye, momentS: Seconds, seconds: Seconds, speed: number): EyeLife {
  const lids = lidsOf(eye, life, momentS), open = openShare(eye, lids, life.pupilMm), lux = luxOf(light), used = usedToCdM2(life.coneGone, life.pupilMm);
  const past = [...life.past.filter(({ atS }, k, all) => atS > momentS - PUPIL_WAITS_S || all[k + 1] === undefined || all[k + 1]!.atS > momentS - PUPIL_WAITS_S), { atS: momentS, lux: lux * open }];
  const wide = pupilDiameterMm(past[0]!.lux / FIELD_SR, eye.ageYears), pupilMm = toward(life.pupilMm, wide, seconds, wide < life.pupilMm ? NARROWS_S : WIDENS_S);

  const rating = ratingOf(felt({ ...light, fieldCdM2: light.fieldCdM2 * open }, used), used), squint = squintFor(rating);
  const earlier = past.find(({ atS }) => atS > momentS - SUDDEN_WITHIN_S)!.lux;
  const startles = rating < STARTLING_RATING && lux > SUDDEN * Math.max(earlier, 1e-3) && open > 0.5 && momentS - life.startledAtS > CALM_AGAIN_S;

  const quick = seconds * speed, dimmed = open * (pupilMm / pupilDiameterMm(lux / FIELD_SR, eye.ageYears)) ** 2;
  const usual = Math.max(1e-7, (light.usualCdM2 + veilOf(light.lamps)) * Math.max(dimmed, 1e-4)), dim = usual * light.rodShare;
  const trolands = (lux / FIELD_SR) * open * areaMm2(pupilMm);
  const follows = (from: number, to: number, constant: { readonly up: Seconds; readonly down: Seconds }) =>
    Math.exp(toward(Math.log(from), Math.log(to), quick, to > from ? constant.up : constant.down));
  return {
    momentS, settledAtS: life.settledAtS, pupilMm, rating, past, shut: lids.shut,
    squint: toward(life.squint, squint, seconds, squint > life.squint ? LIDS_CLOSE_S : LIDS_EASE_S),
    startledAtS: startles ? momentS + BLINK_WAITS_S : life.startledAtS,
    coneCdM2: follows(life.coneCdM2, usual, CONE_S), rodCdM2: follows(life.rodCdM2, dim, ROD_S),
    coneGone: cone_gone(life.coneGone, trolands, quick), rodGone: rod_gone(life.rodGone, trolands * light.rodShare, quick),
  };
}
