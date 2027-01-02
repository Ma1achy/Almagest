import { afterEach, expect, it, vi } from 'vitest';
import { workerCrew, type CrewCall, type CrewMessage, type CrewPort, type CrewStep } from '../../../../../src/engine/run/jobs/crew';
import { Jobs, type Plan } from '../../../../../src/engine/run/jobs/queue';

const plan = { id: 'of', jobs: {
  held: { estimateMs: 5000, alone: () => 'galaxy' },
  lead: { estimateMs: 5000, opens: 12_000, alone: () => 'galaxy', sliceMs: () => 20, steps: () => [][Symbol.iterator]() as never },
  tile: { estimateMs: 40, sliceMs: () => 20, steps: () => [][Symbol.iterator]() as never },
  patch: { estimateMs: 2, isFirst: () => true },
} } satisfies Plan;

afterEach(() => { vi.unstubAllGlobals(); });

function queueOf(hands: number) {
  vi.stubGlobal('Worker', class {});
  const heard: { hand: number; call: CrewCall | CrewStep }[] = [], ports: CrewPort[] = [];
  const jobs = new Jobs(workerCrew(() => {
    const hand = ports.length, port: CrewPort = { terminate() {}, postMessage(call) { if ('job' in call || 'step' in call) heard.push({ hand, call }); } };
    ports.push(port);
    return port;
  }, hands));
  jobs.open();
  const say = (hand: number, data: CrewMessage) => ports[hand]!.onmessage?.({ data } as MessageEvent<CrewMessage>);
  for (let hand = 0; hand < hands; hand++) say(hand, { id: 0, ready: true });
  const ask = (job: keyof typeof plan.jobs, n: number, reason: 'going' | 'screen' | 'pressed', px: number) => { jobs.request(plan, job, { n }, reason, undefined, () => px).catch(() => {}); };
  return { jobs, heard, say, ask };
}

it('gives a hand that the far web lays down to the pressed ground, though a longer way waits at the head of the line for a hand that is taken', () => {
  const { jobs, heard, say, ask } = queueOf(2);
  ask('held', 0, 'screen', 900);
  ask('tile', 0, 'going', 1);
  expect(heard.map(({ hand, call }) => 'job' in call && `${call.job} ${hand}`)).toEqual(['held 0', 'tile 1']);
  ask('lead', 0, 'screen', 500);
  for (let n = 0; n < 6; n++) ask('patch', n, 'pressed', 1000);
  ask('tile', 1, 'going', 2);
  say(1, { id: heard[1]!.call.id, paused: true });
  expect(heard.slice(2).map(({ hand, call }) => 'job' in call ? `${call.job} ${hand}` : call.step)).toEqual(Array.from({ length: 6 }, () => 'patch 1'));
  jobs.stop();
});
