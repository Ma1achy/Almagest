import { afterEach, expect, it, vi } from 'vitest';
import { present } from '../../../names/present';
import { workerCrew, READY, type CrewCall, type CrewMessage, type CrewPort } from '../../../../../src/engine/run/jobs/crew';

afterEach(() => { vi.restoreAllMocks(); });
const settled = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

// Hands that answer only when they are told to, and a clock that goes only when it is told
function bench(hands: number) {
  let ms = 0;
  const limits = new Set<{ due: number; end: AbortController }>();
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(wait => { const end = new AbortController(); limits.add({ due: ms + wait, end }); return end.signal; });
  const pass = (by: number) => { ms += by; for (const limit of [...limits]) if (limit.due <= ms) { limits.delete(limit); limit.end.abort(); } };
  const given: { hand: number; id: number; job: string }[] = [], ports: CrewPort[] = [];
  const crew = workerCrew(() => {
    const hand = ports.length, port: CrewPort = { terminate() {}, postMessage(message) { if ('job' in message) { const { id, job } = message as CrewCall; given.push({ hand, id, job }); } } };
    ports.push(port);
    return port;
  }, hands, () => ms);
  const say = (hand: number, data: CrewMessage) => { present(ports[hand] ?? null).onmessage?.({ data } as MessageEvent<CrewMessage>); };
  const ends = (job: string, from = 0) => { const { hand, id } = present(given.slice(from).find(one => one.job === job) ?? null); say(hand, { id, made: { job, hand }, ms: 1 }); };
  const ask = (job: string, estimateMs: number, { first = false, alone }: { first?: boolean; alone?: string } = {}) => {
    const made = crew.run('land', job, {}, estimateMs, alone, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, first);
    made.catch(() => {});
    return made;
  };
  const handOf = (job: string) => given.filter(one => one.job === job).map(({ hand }) => hand);
  return { crew, ask, pass, say, ends, handOf, begin: () => { crew.open?.(); for (let i = 0; i < hands; i++) say(i, READY); } };
}

it('gives a first form that has stood behind other work for as long as it takes to the first hand that is free', async () => {
  const { crew, ask, pass, ends, handOf, begin } = bench(2);
  begin();
  void ask('stuck', 5); void ask('other', 5);
  const form = ask('form', 45, { first: true }), behind = present(handOf('form')[0] ?? null), freed = behind === 0 ? 1 : 0, [stuck, other] = handOf('stuck')[0] === behind ? ['stuck', 'other'] : ['other', 'stuck'];
  pass(50);
  expect(handOf('form')).toEqual([behind]);
  ends(other);
  expect(handOf('form')).toEqual([behind, freed]);
  ends(stuck);
  ends('form');
  let told = false;
  void form.then(() => { told = true; });
  await settled();
  expect(told).toBe(false);
  ends('form', 3);
  expect(await form).toEqual({ job: 'form', hand: freed });
  crew.stop();
});

it('moves it also when the other hand was free before its time was over', () => {
  const { crew, ask, pass, ends, handOf, begin } = bench(2);
  begin();
  void ask('stuck', 5); void ask('other', 5); void ask('form', 45, { first: true });
  const behind = handOf('form')[0];
  ends(handOf('stuck')[0] === behind ? 'other' : 'stuck');
  expect(handOf('form')).toHaveLength(1);
  pass(44);
  expect(handOf('form')).toHaveLength(1);
  pass(1);
  expect(handOf('form')).toHaveLength(2);
  pass(500);
  expect(handOf('form')).toHaveLength(2);
  crew.stop();
});

it.each([['what is no first form', {}], ['what keeps a place of its own on a hand', { first: true, alone: 'water region' }]])('leaves %s where it is', (_what, how) => {
  const { crew, ask, pass, ends, handOf, begin } = bench(2);
  begin();
  void ask('stuck', 5); void ask('other', 5); void ask('form', 45, how);
  pass(1000);
  ends(handOf('stuck')[0] === handOf('form')[0] ? 'other' : 'stuck');
  pass(1000);
  expect(handOf('form')).toHaveLength(1);
  crew.stop();
});
