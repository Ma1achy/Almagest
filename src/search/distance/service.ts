import { hasWorkers, work } from '../../engine/run/jobs';
import { browserShelf } from '../../engine/run/memory/shelf';
import type { StellarRoot } from '../../makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import { cosmologyIn } from '../../universe/cosmology';
import { arraysOf } from '../../engine/run/memory/buffers';
import { HELD_DRAWS, visitFor, type DrawSource } from './galaxy';
import { placeParts } from '../../universe/address/place-key';
import { nowAt } from '../../universe/time/now';
import { knownStar } from './known';
import { questionKey, rememberStar } from './notes';
import { BoundedMap } from '../../core/memory/cache';
import { attempt, attemptAsync, broken, failed, succeeded } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import { nextTurn } from '../../core/workers/turn';
import { joinedSteps } from '../../makers/cosmos/galaxy/laws/region-shares';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { Answer, UniverseAsked } from '../../universe/address/faces';
import { written, type Moment } from '../../universe/time/clock';
import type { GalaxyLaws } from '../../makers/cosmos/galaxy/laws/face';
import { keepRegions } from '../../makers/cosmos/galaxy/laws/nebulae';
import { families } from '../../makers/cosmos/galaxy/physics/nebular/families';
import { starHere, type StarQuestion, type StarReading } from './addressed';
import type { PreparedStars } from './stellar-index';

export interface DrawQuestion {
  readonly galaxy: string;
  readonly galaxySeed: number;
  readonly params: ProceduralGalaxyParams;
  readonly oldestGyr: number;
}

type Reply = Answer<StarReading> | Answer<PreparedStars>;
const waits = new Map<number, { face: string; rootKey?: string; answer(reply: Reply): void }>();
let worker: Worker | undefined, next = 0;
const unavailable = (face: string, cause: unknown) => ({ kind: 'not-loaded' as const, face, why: String(cause) });

const localCatalogue = () => typeof document === 'undefined' &&
  (typeof Worker === 'undefined' || !hasWorkers() && 'importScripts' in globalThis);

const delivered = new BoundedMap<string, number>(HELD_DRAWS);
function start() {
  const hand = spawn('Stars', () => new Worker(new URL('../../session/workers/star.worker.ts', import.meta.url), { type: 'module' }), why => {
    hand.terminate();
    worker = undefined;
    delivered.clear();
    for (const wait of waits.values()) wait.answer(failed(unavailable(wait.face, why)));
    waits.clear();
  });
  hand.onmessage = ({ data: { id, answer, root } }: MessageEvent<{ id: number; answer: Reply; root?: StellarRoot }>) => {
    const wait = waits.get(id);
    waits.delete(id);
    if (wait?.rootKey && root) browserShelf()?.give(wait.rootKey, root);
    wait?.answer(answer);
  };
  return hand;
}

async function request(
  ask: StarQuestion | DrawQuestion, face: string, source?: DrawSource, rootKey?: string, root?: StellarRoot,
): Promise<Answer<StarReading | PreparedStars>> {
  if (typeof Worker === 'undefined') return failed(unavailable(face, 'This page cannot start the star worker.'));
  const made = source && !delivered.has(source.key) ? await source.read() : undefined;
  if (made && !made.ok) return made;
  const prior = source && delivered.peek(source.key);
  const draw = prior === undefined ? made?.value : undefined;
  return new Promise(answer => {
    const id = next++;
    waits.set(id, { face, answer, rootKey });
    const sent = attempt(() => (worker ??= start()).postMessage({
      ...ask, id, draw, prior, root, saveRoot: !!rootKey && !root,
    }, draw ? arraysOf(draw) : []), cause => unavailable(face, cause));
    if (sent.ok && source) delivered.set(source.key, prior ?? id);
    if (!sent.ok) {
      waits.delete(id);
      answer(sent);
    }
  });
}

export async function readStar(ask: StarQuestion): Promise<Answer<StarReading>> {
  const known = knownStar(ask);
  if (known) return known;
  if (hasWorkers()) {
    const visit = visitFor(ask.seed, ask.how);
    const jobs = work();
    if (!visit) {
      const reader = await attemptAsync(() => import('../../session/workers/stars'), cause => unavailable('ages', cause));
      return reader.ok ? reader.value.crewStar(jobs, ask) : reader;
    }
    const reply = await visit.star(ask);
    if (reply.ok) rememberStar({ key: questionKey(ask), reading: reply.value }, jobs);
    return reply;
  }
  const read = visitFor(ask.seed, ask.how)?.draw;
  const parts = placeParts(ask.address);
  const now = nowAt(ask.how, ask.moment, cosmologyIn(ask.how));
  const draw = read && now.ok && parts.ok && parts.value.star
    ? read({ address: parts.value.galaxy, etaMpc: now.value.eta }) : undefined;
  const shelf = browserShelf();
  const rootKey = shelf && parts.ok && parts.value.star?.[0] ? 'stellar-root-3/' + questionKey({ ...ask, address: parts.value.galaxy }) : undefined;
  const root = rootKey ? await shelf!.take(rootKey) as StellarRoot | undefined : undefined;
  const local = localCatalogue() && draw ? await draw.read() : undefined;
  if (local && !local.ok) return local;
  const reply = localCatalogue() ? starHere(ask, local?.value, { root }) : await request(ask, 'ages', draw, rootKey, root);
  if (!reply.ok) return reply;
  if (!('star' in reply.value)) return broken('Return the requested star from its worker.');
  rememberStar({ key: questionKey(ask), reading: reply.value });
  return succeeded(reply.value);
}

const prepared = new BoundedMap<string, Promise<Answer<PreparedStars>>>(3);

export async function readDraw(ask: DrawQuestion, visit?: Pick<StarQuestion, 'seed' | 'how'> & { etaMpc: number }): Promise<Answer<PreparedStars | undefined>> {
  if (localCatalogue()) return succeeded(undefined);
  const key = JSON.stringify(ask);
  return prepared.getOrMake(key, async () => {
    const read = visit && visitFor(visit.seed, visit.how)?.draw;
    const draw = visit && read ? read({ address: ask.galaxy, etaMpc: visit.etaMpc }) : undefined;
    const reply = hasWorkers() ? await prepare(ask, draw, visit) : await request(ask, 'star-tree', draw);
    if (!reply.ok) {
      prepared.delete(key);
      return reply;
    }
    return 'bright' in reply.value ? { ok: true, value: reply.value } : broken('Return the prepared stellar draw from its worker.');
  });
}

export async function readYoungStars(laws: GalaxyLaws, { seed, how }: UniverseAsked, moment: Moment): Promise<Answer<void>> {
  if (localCatalogue() || !hasWorkers()) return succeeded(undefined);
  const read = await attemptAsync(async () => (await import('../../session/workers/stars')).crewYoungStars(work(),
    { seed, how, address: laws.record.address, ticks: written(moment), revision: 0 }), cause => unavailable('star-tree', cause));
  if (!read.ok) return read;
  if (!read.value.ok) return read.value;
  // source: OURS, the worker of the pictures joins them here, and a picture that is asked for goes between two shares
  const join = joinedSteps(read.value.value);
  let step = join.next();
  for (; !step.done; step = join.next()) await nextTurn();
  const drawn = step.value;
  families(laws, moment).forEach((part, i) => { if (drawn[i]) keepRegions(part.laws, part.moment, drawn[i]); });
  return succeeded(undefined);
}

async function prepare(question: DrawQuestion, source?: DrawSource, visit?: Parameters<typeof readDraw>[1]): Promise<Answer<PreparedStars>> {
  const reader = await attemptAsync(() => import('../../session/workers/stars'), cause => unavailable('star-tree', cause));
  return reader.ok ? reader.value.crewDraw(work(), question, source, visit) : reader;
}
