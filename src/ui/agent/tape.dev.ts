import { attempt, failed, succeeded, type Result } from '../../core/result';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { CameraState } from '../../engine/render/camera/flight/state';
import { commonIn } from '../../universe/common';
import { moment, seconds } from '../../universe/time/clock';
import type { BareSession } from '../../session/index';
import type { VerbFault } from '../../session/plug/contract';
import type { Steers } from './serve.dev';
import { turnOf, type Waits } from './settled.dev';
import { heard } from '../../core/workers/spawn';

interface Drive { readonly steer: Steers; readonly waits: Waits }

interface Stand {
  readonly moment: string;
  readonly camera: string;
  readonly address: string | null;
  readonly body: string | null;
}
interface Step { readonly words: readonly string[]; readonly clock: string; readonly to: Stand }
interface Tape { readonly seed: number; readonly recipe: string; readonly start: Stand; readonly steps: Step[] }

// source: OURS, a reading of a system takes a few seconds at most in software
const ARRIVE_MS = 60_000;

const tapes = new WeakMap<BareSession, Map<string, Tape>>();
const running = new WeakMap<BareSession, Tape>();
const use = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });

function bits(_: string, value: unknown) {
  if (typeof value === 'bigint') return String(value);
  if (typeof value !== 'number') return value;
  const words = new BigUint64Array(new Float64Array([value]).buffer);
  return 'f' + words[0]!.toString(16);
}
function numberFrom(_: string, value: unknown) {
  if (typeof value !== 'string' || !/^f[0-9a-f]{1,16}$/.test(value)) return value;
  return new Float64Array(new BigUint64Array([BigInt('0x' + value.slice(1))]).buffer)[0];
}

function standOf(s: BareSession): Stand {
  const { place, ...camera } = s.camera;
  const kept = { ...camera, ...place && { place: { frame: place.at.frame.id, cell: place.at.cell, offset: place.at.offset, flyPos: place.flyPos } } };
  return { moment: String(s.clock.now), camera: JSON.stringify(kept, bits), address: s.address ?? null, body: s.travel?.target || null };
}
interface KeptPlace { frame: string; cell: Vec3; offset: Vec3; flyPos: Vec3 }
function put(s: BareSession, stand: Stand): Result<void, VerbFault> {
  s.clock.now = moment(BigInt(stand.moment));
  s.travel?.syncClock();
  const { place, ...camera } = JSON.parse(stand.camera, numberFrom) as Partial<CameraState> & { place?: KeptPlace };
  const frame = place && s.flightFrames().known.find(known => known.id === place.frame);
  if (place && !frame) return use(`The frame ${place.frame} is not open here. Go where the recording started`);
  Object.assign(s.camera, camera, { place: place && { at: { frame: frame!, cell: place.cell, offset: place.offset }, flyPos: place.flyPos } });
  s.markDirty();
  return succeeded(undefined);
}
const same = (a: Stand, b: Stand) => a.moment === b.moment && a.camera === b.camera && a.address === b.address && a.body === b.body;

// source: OURS, turns enough for the eye to ride a frame that has just arrived
const RIDE_TURNS = 3;

async function arrived(session: BareSession, waits: Waits) {
  let ready = false;
  const coming = session.travel?.stars.ready;
  if (coming) heard(coming.then(() => { ready = true; }), 'The bodies at the date');
  for (const late = AbortSignal.timeout(ARRIVE_MS); coming && !ready && !late.aborted;) await turnOf(waits);
  for (let i = 0; i < RIDE_TURNS; i++) await turnOf(waits);
}

export function recordingOn(session: BareSession, waits: Waits) {
  const tape = running.get(session);
  return tape && { async before(words: readonly string[]) {
    await arrived(session, waits);
    const from = standOf(session);
    return async () => {
      await arrived(session, waits);
      const to = standOf(session);
      if (!same(from, to)) tape.steps.push({ words: [...words], clock: from.moment, to });
    };
  } };
}

const held = (session: BareSession) => tapes.get(session) ?? tapes.set(session, new Map()).get(session)!;

const summary = (name: string, tape: Tape) => ({ name, seed: tape.seed, steps: tape.steps.length,
  seconds: tape.steps.length ? seconds(BigInt(tape.steps.at(-1)!.to.moment) - BigInt(tape.start.moment)) : 0 });

function apart(a: Stand, b: Stand): string[] {
  const out: string[] = [];
  if (a.moment !== b.moment) out.push('clock');
  if (a.address !== b.address || a.body !== b.body) out.push('place');
  const x = JSON.parse(a.camera) as Record<string, unknown>, y = JSON.parse(b.camera) as Record<string, unknown>;
  for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[key]) !== JSON.stringify(y[key])) out.push('camera.' + key);
  return out;
}

function largestShare(a: Stand, b: Stand) {
  const numbers = (stand: Stand) => {
    const out: number[] = [];
    JSON.parse(stand.camera, (key, value) => { const read = numberFrom(key, value); if (typeof read === 'number') out.push(read); return read; });
    return out;
  };
  const x = numbers(a), y = numbers(b);
  return x.reduce((most, value, i) => value === y[i] ? most : Math.max(most, Math.abs(value - y[i]!) / Math.max(Math.abs(value), Math.abs(y[i]!))), 0);
}

export function firstDifference(a: Tape, b: Tape) {
  if (a.seed !== b.seed || a.recipe !== b.recipe) return { step: -1, differs: ['seed or recipe'] };
  if (!same(a.start, b.start)) return { step: -1, differs: apart(a.start, b.start) };
  for (let step = 0; step < Math.max(a.steps.length, b.steps.length); step++) {
    const x = a.steps[step], y = b.steps[step];
    if (!x || !y) return { step, differs: ['one recording ends here'] };
    if (x.words.join(' ') !== y.words.join(' ')) return { step, differs: [`asked ${x.words.join(' ')} and ${y.words.join(' ')}`] };
    if (!same(x.to, y.to)) return { step, differs: apart(x.to, y.to), largestShare: largestShare(x.to, y.to) };
  }
}

async function replay(session: BareSession, tape: Tape, seed: number, { steer, waits }: Drive) {
  if (tape.seed !== seed || tape.recipe !== JSON.stringify(commonIn(session.obs))) return use(`This was recorded in seed ${tape.seed}. Open a visit of that seed and recipe`);
  const here = standOf(session);
  if (here.address !== tape.start.address || here.body !== tape.start.body) {
    return use(`This starts at ${tape.start.address}${tape.start.body ? ' body ' + tape.start.body : ''}. Go there, then replay`);
  }
  const { askBare } = await import('./serve.dev');
  await arrived(session, waits);
  const stood = put(session, tape.start);
  if (!stood.ok) return stood;
  const played: Tape = { ...tape, start: standOf(session), steps: [] };
  running.set(session, played);
  try {
    for (const step of tape.steps) {
      session.clock.now = moment(BigInt(step.clock));
      await askBare(session, [...step.words], steer, waits);
    }
  } finally { running.delete(session); }
  const differs = firstDifference(tape, played);
  return succeeded({ replayed: played.steps.length, of: tape.steps.length, sameBits: !differs,
    ...differs && { differs, next: 'A star system keeps the last bits of the dates it has been through: record and replay each in a visit just opened and taken to the start' }, ...summary('replay', played) });
}

function loaded(text: string): Result<Tape, VerbFault> {
  const parsed = attempt(() => JSON.parse(text) as Partial<Tape> | null, why => ({ kind: 'usage' as const, say: `Give the text that flight show returned: ${String(why)}` }));
  if (!parsed.ok) return parsed;
  const read = parsed.value;
  return read && typeof read.seed === 'number' && typeof read.recipe === 'string' && read.start && Array.isArray(read.steps) ? succeeded(read as Tape) : use('Give the text that flight show returned');
}

export async function tapeAsked(session: BareSession, args: readonly string[], seed: number, drive: Drive): Promise<Result<unknown, VerbFault>> {
  const [action, name = '', other = ''] = args, all = held(session);
  if (action === 'list') return succeeded({ recordings: [...all].map(([key, tape]) => summary(key, tape)), recording: running.has(session) });
  if (action === 'record') {
    if (running.has(session)) return use('A recording is running. Use flight stop first');
    const tape: Tape = { seed, recipe: JSON.stringify(commonIn(session.obs)), start: standOf(session), steps: [] };
    all.set(name, tape);
    running.set(session, tape);
    return succeeded({ recording: name, seed });
  }
  if (action === 'stop') {
    const tape = running.get(session);
    if (!tape) return use('Nothing is being recorded. Use flight record NAME');
    running.delete(session);
    const [key] = [...all].find(([, held]) => held === tape) ?? [''];
    return succeeded(summary(key, tape));
  }
  if (action === 'load') {
    const read = loaded(other);
    if (!read.ok) return read;
    all.set(name, read.value);
    return succeeded(summary(name, read.value));
  }
  const tape = all.get(name);
  if (!tape) return use(`No recording ${name}. Run flight list`);
  if (action === 'show') return succeeded({ name, text: JSON.stringify(tape) });
  if (action === 'replay') return replay(session, tape, seed, drive);
  const second = all.get(other);
  if (!second) return use(`No recording ${other}. Run flight list`);
  const differs = firstDifference(tape, second);
  return succeeded({ first: summary(name, tape), second: summary(other, second), sameBits: !differs, ...differs && { differs } });
}
