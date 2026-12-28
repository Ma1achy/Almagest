import { template } from '../../../../../src/kinds/shared/template/world';
import { expect, it, vi } from 'vitest';
import { workerCrew, type CrewMessage, type CrewCall, type CrewReply, type CrewStep } from '../../../../../src/engine/run/jobs/crew';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import { inCell, Placer, placing, type NearGround } from '../../../../../src/engine/run/things/place';
import { slices } from '../../../../../src/engine/run/memory/slices';

const R = 6e6, later = () => new Promise(r => setImmediate(r));
const ground: NearGround = { body: 'a', frame: 'a/ground', radiusM: R, gravity: 9.8, seed: 1, eyeM: [0, 0, R + 2] };
const row: AnyKind = { ...template, id: 'row', reachM: () => 1, place: { layers: [{ cellM: 1e9, reachM: 150 }], tally: function* () { yield;
return { count: 3, what: 'oak', tallM: 9 }; },
  *items(_: unknown, c: Cell) {
    for (let n = 0; n < 3; n++) yield { n, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * R) as [number, number, number], turn: [0, 0, 0, 1] }, data: {} };
  } } };

it('shows the things of a cell as they are made, each in place of one that was told', async () => {
  const source = placing([row]), run = slices([source]), waiting: (() => Promise<void>)[] = [];
  const crew = workerCrew(() => {
    const worker = { onmessage: null as ((e: { data: CrewMessage }) => void) | null, terminate() {},
      postMessage(call: CrewCall | CrewStep) { waiting.push(async () => { const out = await run(call);
      if (out) worker.onmessage!({ data: structuredClone(out.reply) as CrewReply }); }); } };
    queueMicrotask(() => worker.onmessage?.({ data: { id: 0, ready: true } }));
    return worker;
  }, 1);
  const jobs = new Jobs(crew), index = new ItemIndex(), placer = new Placer(index);
  placer.tallies = true;
  const update = () => placer.update([row], [ground], () => ({}), () => jobs, source, 7);
  let clock = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clock += 1000);
  update();
  const seen: [number, number][] = [];
  for (let i = 0; i < 60 && (waiting.length || !placer.idle); i++) {
    await waiting.shift()?.();
    await later();
    update();
    const now: [number, number] = [index.size, placer.standIns()[0]?.tally.count ?? 0];
    if (String(seen.at(-1)) !== String(now)) seen.push(now);
  }
  vi.restoreAllMocks();
  expect(seen.filter(([size, told]) => size || told)).toEqual([[0, 3], [1, 2], [2, 1], [3, 0]]);
  expect(placer.idle).toBe(true);
  jobs.stop();
});
