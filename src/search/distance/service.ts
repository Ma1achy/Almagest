import { BoundedMap } from '../../core/memory/cache';
import { attempt, broken, failed, succeeded } from '../../core/result';
import { spawn } from '../../core/workers/spawn';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { Answer } from '../../universe/address/faces';
import { starAtAddress, type StarQuestion } from './addressed';
import type { PreparedStars } from './draw';
import type { LocatedStar } from './field';

export interface DrawQuestion {
  readonly galaxy: string;
  readonly galaxySeed: number;
  readonly params: ProceduralGalaxyParams;
  readonly oldestGyr: number;
}

type Reading = { star: LocatedStar; unitPc: number };
type Reply = Answer<Reading> | Answer<PreparedStars>;
const waits = new Map<number, { face: string; answer(reply: Reply): void }>();
let worker: Worker | undefined, next = 0;
const unavailable = (face: string, cause: unknown) => ({ kind: 'not-loaded' as const, face, why: String(cause) });

const localCatalogue = () => typeof Worker === 'undefined' && typeof document === 'undefined';

function start() {
  const hand = spawn('Stars', () => new Worker(new URL('../../session/workers/star.worker.ts', import.meta.url), { type: 'module' }), why => {
    hand.terminate();
    worker = undefined;
    for (const wait of waits.values()) wait.answer(failed(unavailable(wait.face, why)));
    waits.clear();
  });
  hand.onmessage = ({ data: { id, answer } }: MessageEvent<{ id: number; answer: Reply }>) => {
    const wait = waits.get(id);
    waits.delete(id);
    wait?.answer(answer);
  };
  return hand;
}

function request(ask: StarQuestion | DrawQuestion, face: string): Promise<Reply> {
  if (typeof Worker === 'undefined') return Promise.resolve(failed(unavailable(face, 'This page cannot start the star worker.')));
  return new Promise(answer => {
    const id = next++;
    waits.set(id, { face, answer });
    const sent = attempt(() => (worker ??= start()).postMessage({ ...ask, id }), cause => unavailable(face, cause));
    if (!sent.ok) {
      waits.delete(id);
      answer(sent);
    }
  });
}

export async function readStar(ask: StarQuestion): Promise<Answer<Reading>> {
  if (localCatalogue()) return starAtAddress(ask);
  const reply = await request(ask, 'ages');
  if (!reply.ok) return reply;
  return 'star' in reply.value ? { ok: true, value: reply.value } : broken('Return the requested star from its worker.');
}

const prepared = new BoundedMap<string, Promise<Answer<PreparedStars>>>(3);

export async function readDraw(ask: DrawQuestion): Promise<Answer<PreparedStars | undefined>> {
  if (localCatalogue()) return succeeded(undefined);
  const key = JSON.stringify(ask);
  return prepared.getOrMake(key, async () => {
    const reply = await request(ask, 'star-tree');
    if (!reply.ok) {
      prepared.delete(key);
      return reply;
    }
    return 'bright' in reply.value ? { ok: true, value: reply.value } : broken('Return the prepared stellar draw from its worker.');
  });
}
