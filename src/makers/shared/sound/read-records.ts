import { failed, succeeded, type Result } from '../../../core/result';
import { SOUND_RECORDS } from './records/catalogue';
import type { SoundPart, SoundRecord } from './records/form';

export interface SoundWord { readonly what: string; readonly per?: number | string; readonly f?: number; readonly long?: number; readonly loud?: number; readonly phase?: number }
export interface NoSuchWord { readonly kind: 'no-such-sound-word'; readonly word: string }
export interface NotAPeriod { readonly kind: 'not-a-period'; readonly text: string }
const FROM_WORDS = 'PRIOR: pitch, length and loudness as the record says them; stuffs and shapes a first reading of its words.';

function periodOf(per: number | string, ownS: number): Result<number, NotAPeriod> {
  if (typeof per === 'number') return succeeded(per);
  const said = /^=per(?:([*/])([\d.]+))?$/.exec(per), by = Number(said?.[2] ?? 1);
  if (!said || !(by > 0)) return failed({ kind: 'not-a-period', text: per });
  return succeeded(said[1] === '/' ? ownS / by : ownS * by);
}

const LOUD_PA = 0.05;
// source: the ring has fallen by e^6.9, 60 dB, after `long` seconds: loss = 6.9 / (pi f long).
const lossFor = (pitchHz: number, lengthS: number) => 6.9 / (Math.PI * pitchHz * lengthS);
export function partOfWord(word: SoundWord, index: number, ownS: number): Result<SoundPart, NoSuchWord | NotAPeriod> {
  const period = periodOf(word.per ?? '=per', ownS);
  if (!period.ok) return period;
  const periodS = period.value, pitchHz = word.f ?? 220, durationS = word.long ?? 0.5, loud = word.loud ?? 0.4, phase = word.phase ?? 0, name = `${word.what}-${index}`, loudPa = LOUD_PA * loud;
  const comes = { periodS, durationS, phase }, struck = { pitchHz, periodS, phase, speedMs: loud, beddingLoss: lossFor(pitchHz, durationS) };
  switch (word.what) {
    case 'hum': return succeeded({ name, law: 'cycle', numbers: { ...comes, pitchHz, overtones: 6, overtoneSlope: 1.4, ringsAtHz: 2 * pitchHz, ringsInSolid: 1, rumbleShare: 0.15, loudPa } });
    case 'rush': return succeeded({ name, law: 'turbulence', numbers: { ...comes, peakHz: pitchHz, loudPa } });
    case 'creak': return succeeded({ name, law: 'rub', shape: 'bar', struck: 'frame', striker: 'frame', numbers: { ...comes, pitchHz, thicknessM: 0.025, speedMs: 0.125 * loud, loadN: 40 } });
    case 'drip': return succeeded({ name, law: 'bubble', numbers: { periodS, phase, radiusM: MINNAERT_HZ_M / pitchHz, radiusOctaves: 0.08, loudPa } });
    case 'click': return succeeded({ name, law: 'strike', shape: 'bar', struck: 'metal', striker: 'metal', numbers: { ...struck, thicknessM: 0.008, modeCount: 3, strikerKg: 0.01, strikerRadiusM: 0.005 } });
    case 'ring': return succeeded({ name, law: 'strike', shape: 'bar', struck: 'bell', striker: 'frame', numbers: { ...struck, thicknessM: 0.012, strikerKg: 0.1 } });
    case 'thud': return succeeded({ name, law: 'strike', shape: 'plate', struck: 'floor', striker: 'frame', numbers: { ...struck, thicknessM: 0.06, modeCount: 4, strikerKg: 5, strikerRadiusM: 0.1 } });
    default: return failed({ kind: 'no-such-sound-word', word: word.what });
  }
}
// source: Minnaert 1933: radius times pitch of an air bubble in water at one atmosphere, 3.285 m/s.
const MINNAERT_HZ_M = 3.285;

export function deviceSound(id: string, words: readonly SoundWord[], ownS: number): Result<SoundRecord, NoSuchWord | NotAPeriod> {
  const parts: SoundPart[] = [];
  for (const [i, word] of words.entries()) {
    const part = partOfWord(word, i, ownS);
    if (!part.ok) return part;
    parts.push(part.value);
  }
  return succeeded({ id: `device-${id}`, kind: 'instrument', summary: `What ${id} sounds like`, medium: 'earth-air', heardAtM: 1, stuffs: { frame: 'planks', metal: 'worn steel', bell: 'copper', floor: 'basalt' }, causes: {}, parts, source: FROM_WORDS });
}

const MOST_KG = 6000;
export interface PeopleRecord { readonly id: string; readonly body: { readonly mass: number }; readonly stands: { readonly medium: string; readonly solvent: string } }
export interface NoVoiceKnown { readonly kind: 'no-voice-known'; readonly people: string; readonly solvent: string }
export function peopleVoice({ id, body, stands }: PeopleRecord): Result<SoundRecord, NoVoiceKnown> {
  if (stands.solvent !== 'water') return failed({ kind: 'no-voice-known', people: id, solvent: stands.solvent });
  const call = SOUND_RECORDS.get('animal-call')!;
  return succeeded({ ...call, id: `people-${id}`, kind: 'voices', summary: `A voice of ${id}, by the mass of its body`, medium: stands.medium === 'water' ? 'water' : call.medium, causes: { ...call.causes, bodyKg: { ...call.causes.bodyKg!, value: Math.min(MOST_KG, body.mass) } } });
}

export interface CraftRecord { readonly id: string; readonly kind: string; readonly craft: { readonly fuel?: readonly string[]; readonly unit?: number } }
export interface NoThrustSaid { readonly kind: 'no-thrust-said'; readonly craft: string }
// source: PRIOR: 2400 m/s for powder, 3200 m/s for liquids; the width of the nozzle as the root of the thrust.
const POWDER_MS = 2400, LIQUID_MS = 3200;
export function rocketSound({ id, craft }: CraftRecord): Result<SoundRecord, NoThrustSaid> {
  if (craft.unit === undefined) return failed({ kind: 'no-thrust-said', craft: id });
  const rocket = SOUND_RECORDS.get('rocket-air')!, { thrustN, exhaustMs, nozzleM } = rocket.causes, unit = craft.unit;
  return succeeded({ ...rocket, id: `craft-${id}`, summary: `One engine of ${id} in air`, causes: { ...rocket.causes, thrustN: { ...thrustN!, value: unit, min: Math.min(thrustN!.min, unit) }, exhaustMs: { ...exhaustMs!, value: craft.fuel?.includes('solid') ? POWDER_MS : LIQUID_MS }, nozzleM: { ...nozzleM!, value: nozzleM!.value * Math.sqrt(unit / thrustN!.value), min: 0 } } });
}

export interface HornRecord { readonly id: string; readonly need: { readonly signal: string; readonly wave: number } }
export interface HearsNoSound { readonly kind: 'hears-no-sound'; readonly instrument: string; readonly signal: string }
export function hornInWind({ id, need }: HornRecord): Result<SoundRecord, HearsNoSound> {
  if (need.signal !== 'sound') return failed({ kind: 'hears-no-sound', instrument: id, signal: need.signal });
  return succeeded({ id: `instrument-${id}`, kind: 'instrument', summary: `Wind over the mouth of ${id}`, medium: 'earth-air', heardAtM: 1, causes: { windMs: { value: 4.5, min: 0.5, max: 30, unit: 'm/s' } }, source: FROM_WORDS,
    parts: [{ name: 'mouth', law: 'hole', numbers: { depthM: need.wave / 4, sharpness: 10, loudPa: 0.008, loudAtMs: 5 }, follows: { speedMs: { cause: 'windMs', times: 1 } } }] });
}
