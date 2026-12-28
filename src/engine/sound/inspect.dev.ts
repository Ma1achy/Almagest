import { failed, succeeded, type Result } from '../../core/result';
import { stream } from '../../core/stream';
import { BAND_HZ } from '../../makers/shared/sound/wave/bands';
import { CROWDS, crowdOf, type CrowdName } from '../../makers/shared/sound/crowds';
import { renderFarSum, sumOf, type HeardApart } from '../../makers/shared/sound/far-sum';
import { LAWS } from '../../makers/shared/sound/laws';
import type { Numbers } from '../../makers/shared/sound/making';
import { referencePa, type SoundMedium } from '../../makers/shared/sound/wave/medium';
import { SOUND_RECORDS } from '../../makers/shared/sound/records/catalogue';
import { blendRecords, varyRecord, type NothingShared, type SoundRecord } from '../../makers/shared/sound/records/form';
import type { Heard } from '../../makers/shared/sound/render';
import { decibels, loudestHz, middleHz, spectrumOf } from '../../makers/shared/sound/wave/spectrum';
import { SAMPLE_RATE_HZ } from '../../makers/shared/sound/time';
import { wavOf } from '../../makers/shared/sound/wav.dev';
import type { Moment } from '../../universe/time/clock';
import { AS_IT_LIES } from '../simulate/matter/surface/solid';
import { emit, powerOf } from './emit';
import type { SoundScene } from './room/faces';
import { hear, solidsFor, soundNamed, type SoundFault } from './hear';
import { heardNow } from './heard-now';
import { listen } from './listen';
import { gasMedium } from './medium';
import { hearRoom, type HeardRoom } from './room';
import { MEDIUM_NAMES, mediumNamed, type NoSuchMedium } from './medium/media';

export interface SoundAsk { readonly action: string; readonly names: readonly string[]; readonly start: Moment; readonly seconds: number; readonly seed: number; readonly causes: Numbers; readonly stuffs: Readonly<Record<string, string>>; readonly wet: number; readonly gravityMs2?: number; readonly medium?: string; readonly many: number }
export interface NoSuchAction { readonly kind: 'no-such-action'; readonly action: string; readonly has: readonly string[] }
export interface NoSuchCrowd { readonly kind: 'no-such-crowd'; readonly name: string; readonly has: readonly string[] }
type Fault = SoundFault | NoSuchMedium | NothingShared | HeardApart | NoSuchAction | NoSuchCrowd;
type Played = { readonly wavBytes: Uint8Array<ArrayBuffer>; readonly [key: string]: unknown };

const CABIN = 'earth-air', VARIED = 0.5, HALFWAY = 0.5;
const around = (ask: SoundAsk, record: SoundRecord): Result<{ outside: SoundMedium | null; cabin: SoundMedium | null }, NoSuchMedium> => {
  const outside = mediumNamed(ask.medium ?? record.medium), cabin = mediumNamed(CABIN);
  return !outside.ok ? outside : !cabin.ok ? cabin : succeeded({ outside: outside.value, cabin: cabin.value });
};
function told({ pressurePa, atM, wayIncluded }: Heard, reference: number): Played {
  const seen = spectrumOf(pressurePa, SAMPLE_RATE_HZ), { bytes, fullScalePa } = wavOf([pressurePa], SAMPLE_RATE_HZ), loud = (power: number) => power > 0 ? decibels(power, reference) : null;
  return { heardAtM: atM, wayIncluded, loudnessDb: loud(seen.powerPa2), rmsPa: Math.sqrt(seen.powerPa2), loudestHz: seen.powerPa2 > 0 ? loudestHz(seen) : null, middleHz: seen.powerPa2 > 0 ? middleHz(seen) : null, bandHz: BAND_HZ, bandsDb: seen.bandsPa2.map(loud), sampleRateHz: SAMPLE_RATE_HZ, fullScalePa, wavBytes: bytes };
}

function play(record: SoundRecord, ask: SoundAsk): Result<Played, Fault> {
  const place = around(ask, record);
  if (!place.ok) return place;
  const heard = hear(record, { seed: ask.seed, start: ask.start, count: Math.round(ask.seconds * SAMPLE_RATE_HZ), sampleRateHz: SAMPLE_RATE_HZ, causes: ask.causes, stuffs: ask.stuffs }, { ...place.value, ground: { ...AS_IT_LIES, wet: ask.wet }, gravityMs2: ask.gravityMs2 });
  return heard.ok ? succeeded({ sound: record.id, medium: record.insideHull ? CABIN : ask.medium ?? record.medium, ...told(heard.value, referencePa(place.value.outside)) }) : heard;
}
function explain(record: SoundRecord, ask: SoundAsk): Result<object, Fault> {
  const solids = solidsFor(record, ask.stuffs, { ...AS_IT_LIES, wet: ask.wet });
  return solids.ok ? succeeded({ ...record, stuffs: Object.fromEntries(Object.entries({ ...record.stuffs, ...ask.stuffs }).map(([slot, name]) => [slot, { name, ...solids.value[slot] }])), parts: record.parts.map(p => ({ ...p, why: LAWS[p.law].summary })) }) : solids;
}
const isCrowd = (name: string | undefined): name is CrowdName => CROWDS.some(c => c === name);
function far(ask: SoundAsk): Result<Played, Fault> {
  const [name] = ask.names, medium = mediumNamed(ask.medium ?? CABIN);
  if (!isCrowd(name)) return failed({ kind: 'no-such-crowd', name: name ?? '', has: CROWDS });
  if (!medium.ok) return medium;
  const sum = sumOf<SoundFault>(crowdOf(name, ask.many, SOUND_RECORDS), ask.seed, SAMPLE_RATE_HZ, (member, seed, lengthS) => hear(member.record, { seed, start: 0n, count: Math.round(lengthS * SAMPLE_RATE_HZ), sampleRateHz: SAMPLE_RATE_HZ, causes: member.causes }, { outside: medium.value }));
  if (!sum.ok) return sum;
  return succeeded({ crowd: sum.value.id, members: sum.value.count, medium: ask.medium ?? CABIN, ...told(renderFarSum(sum.value, stream(ask.seed, 'sound.crowd'), ask.start, Math.round(ask.seconds * SAMPLE_RATE_HZ), SAMPLE_RATE_HZ), referencePa(medium.value)) });
}

// source: PRIOR: a room of 10 by 7 by 4 m in brick, boards and plaster, at 20 C.
const ROOM = { longM: 10, wideM: 7, highM: 4, walls: 'brick', floor: 'planks', ceiling: 'plaster' }, ROOM_AIR = { pressurePa: 101325, temperatureK: 293.15, molarKg: 0.02896 };
function roomed({ causes, stuffs, seed, wet }: SoundAsk, gives?: Parameters<typeof hearRoom>[4]): Result<HeardRoom, Fault> {
  const wrong = [...Object.keys(causes), ...Object.keys(stuffs)].find(name => !Object.hasOwn(ROOM, name)), small = Object.entries(causes).find(([, m]) => !(m >= 1 && m <= 200));
  if (wrong) return failed({ kind: 'no-such-cause', record: 'room', cause: wrong, has: Object.keys(ROOM) });
  if (small) return failed({ kind: 'cause-outside-range', record: 'room', cause: small[0], value: small[1], min: 1, max: 200 });
  return hearRoom({ ...ROOM, ...causes, ...stuffs }, ROOM_AIR, seed, { ...AS_IT_LIES, wet }, gives);
}
export function sceneInRoom(ask: SoundAsk): Result<SoundScene, Fault> {
  const make = { law: ask.names[0] ?? '', numbers: {}, seed: ask.seed }, power = powerOf(make, gasMedium(ROOM_AIR)!);
  if (!power.ok) return power;
  const heard = roomed(ask, { make, power: power.value });
  return heard.ok ? succeeded({ sources: heard.value.solved.heard, paths: heard.value.solved.paths, tail: heard.value.solved.tail, ears: heard.value.ears, medium: gasMedium(ROOM_AIR) }) : heard;
}
function twoEars(ask: SoundAsk): Result<Played, Fault> {
  const scene = sceneInRoom(ask);
  if (!scene.ok) return scene;
  const heard = listen(() => scene.value, { start: ask.start, lengthS: ask.seconds, emit, fullScaleDb: 94 });
  if (!heard.ok) return heard;
  const { leftPa, rightPa, voices, opsPerBlock } = heard.value, { bytes, fullScalePa } = wavOf([leftPa, rightPa], SAMPLE_RATE_HZ);
  return succeeded({ ...heardNow(scene.value), voices, opsPerBlock: Math.round(opsPerBlock), sampleRateHz: SAMPLE_RATE_HZ, fullScalePa, wavBytes: bytes });
}

export const SOUND_ACTIONS = ['list', 'explain', 'hear', 'far', 'vary', 'blend', 'room', 'ears'] as const;
export function inspectSound(ask: SoundAsk): Result<object | Played, Fault> {
  const [first = '', second = ''] = ask.names;
  if (ask.action === 'list') return succeeded({ sounds: [...SOUND_RECORDS.values()].map(({ id, summary, causes, stuffs }) => ({ id, summary, causes, stuffs })), crowds: CROWDS, media: MEDIUM_NAMES, laws: Object.entries(LAWS).map(([id, law]) => ({ id, summary: law.summary })) });
  if (ask.action === 'far') return far(ask);
  if (ask.action === 'ears') return twoEars(ask);
  if (ask.action === 'room') { const heard = roomed(ask); return heard.ok ? succeeded(heard.value.report) : heard; }
  if (!SOUND_ACTIONS.some(a => a === ask.action)) return failed({ kind: 'no-such-action', action: ask.action, has: SOUND_ACTIONS });
  const record = soundNamed(first);
  if (!record.ok) return record;
  if (ask.action === 'explain') return explain(record.value, ask);
  if (ask.action === 'hear') return play(record.value, ask);
  if (ask.action === 'vary') return play(varyRecord(record.value, ask.seed, VARIED, `${first}-${ask.seed}`), ask);
  const other = soundNamed(second);
  if (!other.ok) return other;
  const blend = blendRecords(record.value, other.value, HALFWAY, `${first}-${second}`);
  return blend.ok ? play(blend.value, ask) : blend;
}
