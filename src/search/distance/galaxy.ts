import type { StarQuestion, StarReading } from './addressed';
import { attempt, failed } from '../../core/result';
import type { DrawMessage, DrawRequest, GalaxyDraw, WorldPart, WorldParts } from '../../session/galaxy/draw';
import type { Answer } from '../../universe/address/faces';
import type { CatalogueAgeAsk, CatalogueRecordAsk, GalaxyAge, RecordAnswer } from '../../universe/catalogue/read';
import type { PastAsk } from '../../session/workers/catalogue-plan';
import type { SystemPast } from '../../universe/ages/system';
import type { Common } from '../../universe/common';
import { catalogueCauses } from '../../universe/catalogue/causes';
import { catalogueKey } from '../../universe/catalogue/key';

// source: FarStars keeps three galaxy fields per catalogue.
export const HELD_DRAWS = 3;
type Reply = Answer<GalaxyDraw>;
export interface DrawSource {
  key: string;
  read(): Promise<Reply>;
}

interface Visit {
  star(ask: StarQuestion): Promise<Answer<StarReading>>;
  past(ask: PastAsk): Promise<Answer<SystemPast>>;
  draw(ask: DrawRequest): DrawSource;
  hosts(): Promise<Answer<ArrayBuffer>>;
  world<P extends keyof WorldParts>(part: P, ask: Omit<WorldPart, 'part'>): Promise<Answer<WorldParts[P]>>;
  record(ask: CatalogueRecordAsk): Promise<Answer<RecordAnswer>>;
  age(ask: CatalogueAgeAsk): Promise<Answer<GalaxyAge>>;
}
const visits = new Map<string, Visit>();
const fault = (cause: unknown) => ({ kind: 'not-loaded' as const, face: 'star-tree', why: String(cause) });

export function shareDraws(worker: Worker, seed: number, how: Common) {
  const key = catalogueKey(seed, catalogueCauses(how));
  const draws = new Map<string, Promise<Reply>>();
  const pending = new Set<() => void>();
  function read<T>(draw: DrawMessage['draw']) {
    return new Promise<Answer<T>>(resolve => {
      const { port1, port2 } = new MessageChannel();
      const cancel = () => done(failed(fault('The visit closed.')));
      const done = (reply: Answer<T>) => {
        port1.close();
        pending.delete(cancel);
        resolve(reply);
      };
      pending.add(cancel);
      port1.onmessage = ({ data }: MessageEvent<Answer<T>>) => done(data);
      port1.onmessageerror = e => done(failed(fault(e.type)));
      const sent = attempt(() => worker.postMessage({ draw, port: port2 } satisfies DrawMessage, [port2]), fault);
      if (!sent.ok) { port2.close(); done(sent); }
    });
  }
  function request(draw: DrawRequest): DrawSource {
    const name = JSON.stringify([key, draw.address, draw.etaMpc]);
    return {
      key: name,
      read() {
        const pending = draws.get(name);
        if (pending) return pending;
        const reply = read<GalaxyDraw>(draw).finally(() => draws.delete(name));
        draws.set(name, reply);
        return reply;
      },
    };
  }
  const visit = { draw: request, star: (star: StarQuestion) => read<StarReading>({ star }), past: (past: PastAsk) => read<SystemPast>({ past }), hosts: () => read<ArrayBuffer>('hosts'),
    world: <P extends keyof WorldParts>(part: P, ask: Omit<WorldPart, 'part'>) => read<WorldParts[P]>({ world: { ...ask, part } }),
    record: (record: CatalogueRecordAsk) => read<RecordAnswer>({ record }), age: (age: CatalogueAgeAsk) => read<GalaxyAge>({ age }) };
  visits.set(key, visit);
  return () => {
    if (visits.get(key) === visit) visits.delete(key);
    for (const cancel of pending) cancel();
  };
}

export const openVisit = (): Visit | undefined => visits.values().next().value;
export const visitFor = (seed: number, how: Common) => visits.get(catalogueKey(seed, catalogueCauses(how)));
