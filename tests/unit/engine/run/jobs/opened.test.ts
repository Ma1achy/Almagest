import { expect, it } from 'vitest';
import { workerCrew, type CrewCall, type CrewMessage } from '../../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { madeThing } from '../../../../../src/kinds/built/models/world';
import type { MadeThing } from '../../../../../src/makers/built/made/things';
import { later } from './turn';

function crewed(hands: number) {
  const sent: CrewCall[][] = [], reply: ((message: CrewMessage) => void)[] = [];
  const crew = workerCrew(() => {
    const at = sent.push([]) - 1, worker = { onmessage: (_: unknown) => {}, terminate() {}, postMessage(message: unknown) { sent[at]!.push(message as CrewCall); } };
    reply.push(data => { worker.onmessage({ data }); });
    return worker as never;
  }, hands);
  return { jobs: new Jobs(crew), sent, reply };
}

const cells = { id: 'place', jobs: { cell: { estimateMs: 100, run: () => ({}) } } };
const cuts = { id: 'made', jobs: { cut: { estimateMs: 15, alone: () => 'a scene', run: () => ({}) } } };

it('gives the cuts of a scene to the hand that opened it for its places', async () => {
  const { jobs, sent, reply } = crewed(3);
  for (let cell = 0; cell < 3; cell++) jobs.ask(cells, 'cell', cell, 9 - cell);
  jobs.begin(cells);
  const opener = sent.findIndex(calls => calls[0]?.data === 1);
  sent.forEach(([call], hand) => { reply[hand]!({ id: call!.id, made: { items: [], ...hand === opener && { opened: ['a scene'] } } }); });
  await later();
  for (let cut = 0; cut < 6; cut++) jobs.ask(cuts, 'cut', cut, 9);
  jobs.begin(cuts);
  for (let round = 0; round < 6; round++) {
    for (const { id, source } of [...sent[opener]!]) if (source === 'made') reply[opener]!({ id, made: {}, ms: 15 });
    await later();
  }
  expect(sent.map(calls => calls.filter(({ source }) => source === 'made').length)).toEqual([0, 1, 2].map(hand => hand === opener ? 6 : 0));
  jobs.stop();
});

it('names the scene of a made thing alike for its places, its cuts and its solid shape', () => {
  const thing = { line: 'craft moon', run: { shape: 0, from: 0, to: 3 }, spanM: 1, sizeM: 1 } as unknown as MadeThing, scene = madeThing.scene!(thing);
  expect(scene).toContain('craft moon');
  for (const job of Object.values(madeThing.jobs!)) expect(job.alone!(job.of!(thing) as never)).toBe(scene);
  expect(madeThing.solid!.scene!(madeThing.solid!.of!(thing)!)).toBe(scene);
});
