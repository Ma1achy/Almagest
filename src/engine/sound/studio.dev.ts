import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { SOUND_RECORDS } from '../../makers/shared/sound/records/catalogue';
import { causesOf } from '../../makers/shared/sound/records/form';
import { wavOf } from '../../makers/shared/sound/wav.dev';
import type { AnswerFault, Take, UniverseAsked } from '../../universe/address/faces';
import { steps } from '../../universe/time/clock';
import { hasWorkers, work } from '../run/jobs';
import type { Jobs } from '../run/jobs/queue';
import { atWalker } from './about-verb';
import { soundPlan } from './around/jobs';
import { Listener, soundingAt } from './around/scene';
import { solidsFor } from './hear';
import { inspectSound, measureScene, type SoundAsk } from './inspect.dev';

export interface StudioRequest {
  readonly universe: UniverseAsked;
  readonly args: readonly string[];
  readonly address: string | null;
  readonly moment: string;
  readonly flags: Readonly<Record<string, string>>;
}
type VerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };
type VerbAsk = UniverseAsked & Pick<StudioRequest, 'args' | 'address' | 'flags'> & { readonly take: Take; readonly moment: bigint };
export type Recording = { readonly wavBytes?: Uint8Array<ArrayBuffer>; readonly [key: string]: unknown };
type Reply = Result<Recording, VerbFault>;
const usage = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });
const fault = (error: object): Result<never, VerbFault> => usage(JSON.stringify(error));

export async function studio(data: StudioRequest, take: Take): Promise<Reply> {
  const { args, address, flags, universe } = data;
  const audition = args[0] === 'studio';
  if (audition && args.length === 1) return succeeded({ sounds: [...SOUND_RECORDS.values()].map(({ id, summary, causes, stuffs }) => ({ id, summary, causes, stuffs })) });
  const seconds = Number(flags.seconds ?? 2), wet = Number(flags.wet ?? 0);
  const seed = Number(flags.number ?? (audition ? universe.seed : 1));
  const many = Number(flags.many ?? 24), gravityMs2 = flags.pull === undefined ? undefined : Number(flags.pull);
  if (!(many >= 1 && many <= 1e6) || (gravityMs2 !== undefined && !(gravityMs2 >= 0.001 && gravityMs2 <= 1000))) {
    return usage('Give a count from 1 to 1000000 and gravity from 0.001 to 1000 m/s².');
  }
  if (!(seconds >= 0.01 && seconds <= 40 && wet >= 0 && wet <= 1 && Number.isSafeInteger(seed))) return usage('Give 0.01 to 40 seconds, a whole seed and wetness from 0 to 1.');
  if (flags.at !== undefined && !Number.isFinite(Number(flags.at))) return usage('Give the date in seconds from the epoch.');
  const start = flags.at === undefined ? undefined : steps(Number(flags.at));
  const causes: Record<string, number> = {}, stuffs: Record<string, string> = {};
  for (const flag of ['change', 'stuff']) {
    if (!flags[flag]) continue;
    for (const pair of flags[flag]!.split(',')) {
      const [name, value, ...rest] = pair.split('=').map(s => s.trim());
      if (!name || !value || rest.length || name === '__proto__') return usage('Give each change as name=value.');
      if (flag === 'stuff') stuffs[name] = value;
      else if (Number.isFinite(Number(value))) causes[name] = Number(value);
      else return usage('Give a number for ' + name + '.');
    }
  }
  if (!audition || args.length === 2) {
    const ask: SoundAsk = { names: args.slice(1), action: audition ? 'hear' : args[0] ?? 'list',
      start: start ?? (audition ? undefined : BigInt(data.moment)), seconds, seed, causes, stuffs, wet, medium: flags.medium, many, gravityMs2 };
    if (!audition) {
      const reply = inspectSound(ask);
      return reply.ok ? succeeded({ ...reply.value }) : fault(reply.error);
    }
    const record = inspectSound({ ...ask, action: 'explain' });
    if (!record.ok) return fault(record.error);
    const reply = inspectSound(ask);
    return reply.ok ? succeeded({ record: record.value, seed, changes: causes, ...reply.value }) : fault(reply.error);
  }
  if (flags.medium || flags.number || flags.wet || flags.pull || flags.many) return usage('For a place use the world seed, local medium and wetness. Choose a record to edit those.');
  const moment = start ?? BigInt(data.moment);
  const walk = await atWalker({ take, args, address, moment });
  if (!walk.ok) return walk;
  const { here, heightM, latitudeDeg, longitudeDeg } = walk.value;
  const layer = soundingAt(here);
  const unused = new Set([...Object.keys(causes), ...Object.keys(stuffs)]);
  const sounding: import('./around/here').Sounding[] = [];
  for (const sound of layer.sounding) {
    const make = sound.make, record = make.record ?? SOUND_RECORDS.get(make.law);
    if (!record) return usage('A record is missing for ' + make.law);
    const numbers = { ...make.numbers }, materials = { ...make.stuffs };
    for (const [key, value] of Object.entries(causes)) if (Object.hasOwn(record.causes, key)) {
      numbers[key] = value;
      unused.delete(key);
    }
    for (const [key, value] of Object.entries(stuffs)) if (Object.hasOwn(record.stuffs ?? {}, key)) {
      materials[key] = value;
      unused.delete(key);
    }
    const valid = causesOf(record, numbers);
    if (!valid.ok) return fault(valid.error);
    const solids = solidsFor(record, materials, make.ground);
    if (!solids.ok) return fault(solids.error);
    sounding.push({ ...sound, make: { ...make, numbers, stuffs: materials } });
  }
  if (unused.size) return usage('Choose causes or materials present at this place. Unknown here are ' + [...unused].join(', '));
  const scape = new Listener(0).hear(here, { ...layer, sounding });
  const sources = scape.scene.sources.map(({ address, make }) => ({
    address, sound: make.law, causes: make.numbers, materials: make.stuffs, why: sounding.find(s => s.address === address)?.why,
  }));
  const report = { address, seed, moment: String(moment), heightM, latitudeDeg, longitudeDeg, sources, silent: scape.silent, untold: scape.untold };
  if (!scape.scene.medium || !scape.scene.paths?.length) return succeeded(report);
  const played = measureScene(scape.scene, moment, seconds);
  if (!played.ok) return fault(played.error);
  const { measured, channels } = played.value;
  const wav = wavOf(channels, measured.sampleRateHz);
  return succeeded({ ...report, ...measured, fullScalePa: wav.fullScalePa, wavBytes: wav.bytes });
}

export async function inStudio(jobs: Jobs, data: StudioRequest): Promise<Reply> {
  const reply = await attemptAsync(() => jobs.request<Reply>(soundPlan, 'studio', data, 'standing'),
    why => ({ kind: 'not-loaded', face: 'sound', why: String(why) } as const));
  return reply.ok ? reply.value : reply;
}

export async function studioVerb(ask: VerbAsk): Promise<Result<object, VerbFault>> {
  const data = { universe: { seed: ask.seed, how: ask.how }, args: ask.args, address: ask.address, moment: String(ask.moment), flags: ask.flags };
  const reply = hasWorkers() ? await inStudio(work(), data) : await studio(data, ask.take);
  if (!reply.ok) return reply;
  const { wavBytes, ...report } = reply.value;
  if (!wavBytes) return succeeded(report);
  const chunks = [];
  for (let i = 0; i < wavBytes.length; i += 16384) chunks.push(String.fromCharCode(...wavBytes.subarray(i, i + 16384)));
  return succeeded({ ...report, wav: btoa(chunks.join('')) });
}
