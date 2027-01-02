import { afterEach, expect, it, vi } from 'vitest';
import { workerCrew, type CrewCall, type CrewMessage, type CrewPort } from '../../../../../src/engine/run/jobs/crew';

afterEach(() => { vi.unstubAllGlobals(); });

function crewOf(hands: number) {
  vi.stubGlobal('Worker', class {});
  const given: string[] = [], calls: CrewCall[] = [], ports: CrewPort[] = [], clock = { ms: 0 };
  const crew = workerCrew(() => {
    const hand = ports.length, port: CrewPort = { terminate() {}, postMessage(call) { if ('job' in call) { given.push(`${call.source}/${call.job} ${hand}`); calls.push(call); } } };
    ports.push(port);
    return port;
  }, hands, () => clock.ms);
  crew.open!();
  const say = (hand: number, data: CrewMessage) => ports[hand]!.onmessage?.({ data } as MessageEvent<CrewMessage>);
  for (let hand = 0; hand < hands; hand++) say(hand, { id: 0, ready: true });
  const ask = (source: string, job: string, estimateMs: number) => { crew.run(source, job, {}, estimateMs, undefined, undefined, undefined, () => {}).catch(() => {}); return calls.at(-1)!.id; };
  return { crew, given, clock, say, ask };
}
const fetchIn = ({ clock, say }: ReturnType<typeof crewOf>, hand: number, id: number, ms: number) => { say(hand, { id, fetching: true }); clock.ms += ms; say(hand, { id, fetching: false }); };

it('lays a page of the ground behind another on the hand that has its code, and not on a free one that would fetch it for two seconds', () => {
  const all = crewOf(2), { crew, given, say, ask } = all, first = ask('planet', 'patch', 2);
  fetchIn(all, 0, first, 2000);
  say(0, { id: first, made: {} });
  ask('planet', 'patch', 2);
  ask('planet', 'patch', 2);
  expect(given).toEqual(['planet/patch 0', 'planet/patch 0', 'planet/patch 0']);
  crew.stop();
});

it('gives it to another hand once that has the code as well, or once the first has more work before it than the fetching takes', () => {
  const all = crewOf(2), { crew, given, say, ask } = all, first = ask('planet', 'patch', 2);
  fetchIn(all, 0, first, 300);
  say(0, { id: first, made: {} });
  ask('star', 'record', 900);
  ask('planet', 'patch', 2);
  expect(given.at(-1)).toBe('planet/patch 1');
  crew.stop();
  const two = crewOf(2), page = two.ask('planet', 'patch', 2);
  fetchIn(two, 0, page, 2000);
  two.say(0, { id: page, made: {} });
  two.crew.run('code of the makers', 'load', {}, 250, undefined, .75).catch(() => {});
  two.say(1, { id: page + 1, made: { systems: ['planet'] } });
  two.ask('planet', 'patch', 2);
  two.ask('planet', 'patch', 2);
  expect(two.given.slice(-2).sort()).toEqual(['planet/patch 0', 'planet/patch 1']);
  two.crew.stop();
});

it('lays nothing on a hand that still fetches code while another is ready', () => {
  const { crew, given, clock, say, ask } = crewOf(3), first = ask('deep-field', 'land', 60);
  say(0, { id: first, fetching: true });
  clock.ms = 500;
  ask('planet', 'patch', 2);
  ask('planet', 'patch', 2);
  expect(given.slice(1).map(one => one.split(' ')[1])).not.toContain('0');
  crew.stop();
});
