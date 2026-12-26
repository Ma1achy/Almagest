import { expect, it } from 'vitest';
import { once } from 'node:events';
import { workerCrew, type CrewCall, type CrewNews, type CrewReply } from '../../../src/engine/crew';
import { GROUND_MAP } from '../../../src/engine/fields/near';
import { ItemIndex } from '../../../src/engine/items';
import { Jobs } from '../../../src/engine/jobs';
import { cellsRound, Placer, placing, settingsOf, type PlaceAsk } from '../../../src/engine/place';
import { tree } from '../../../src/kinds/tree';
import { herb } from '../../../src/kinds/herb';
import { farWood } from '../../../src/kinds/far-wood';
import { filmGround } from './film-ground';
import { program, start } from './placing-worker';

// source: 350 cells take ~28-36x of 12 dry 65x65 relief sheets per worker; uncached/old placing took >180x
const PACE_SHEETS = 12, BUDGET_MULTIPLE = 60;

it('places the landing on four Node workers within the budget', async () => {
  const { ground, note } = filmGround();
  const kinds = [tree, herb, farWood], source = placing(kinds);
  const cells = kinds.map(k => k.place!.layers.reduce((n, l) => n + cellsRound(ground, l.cellM, l.reachM).length, 0));
  expect(cells.reduce((a, b) => a + b, 0)).toBe(616);
  const code = await program(), workers = await Promise.all(Array.from({ length: 4 }, () => start(code)));
  const runPace = (n: number) => Promise.all(workers.map((w, i) => {
    const done = once(w, 'message');
    w.postMessage({ pace: n, from: i * n });
    return done;
  }));
  await runPace(2);
  const paceStart = performance.now();
  await runPace(PACE_SHEETS);
  const paceMs = performance.now() - paceStart, budgetMs = BUDGET_MULTIPLE * paceMs;
  const firstMs = new Map<string, number>(), maps = workers.map(() => 0);
  let next = 0;
  const crew = workerCrew(() => {
    const hand = next++, worker = workers[hand]!, calls = new Map<number, PlaceAsk>();
    const port = {
      onmessage: null as ((e: { data: CrewReply }) => void) | null,
      onerror: null as ((e: Error) => void) | null,
      postMessage(call: CrewCall | CrewNews) {
        if ('id' in call) calls.set(call.id, call.data as PlaceAsk);
        else if (call.topic === GROUND_MAP) maps[hand]!++;
        worker.postMessage(call);
      },
      terminate() { void worker.terminate(); },
    };
    worker.on('message', (data: CrewReply) => {
      const ask = calls.get(data.id)!, key = ask.kind + ask.cell.layer;
      calls.delete(data.id);
      if (!firstMs.has(key)) firstMs.set(key, performance.now() - begin);
      port.onmessage?.({ data });
    });
    worker.on('error', (e: Error) => port.onerror?.(e));
    return port as unknown as Worker;
  }, workers.length);
  const jobs = new Jobs(crew), index = new ItemIndex(), placer = new Placer(index);
  const update = () => placer.update(kinds, [ground], k => settingsOf(k, { amount: 1 }), () => jobs, source);
  const begin = performance.now();
  try {
    jobs.know(GROUND_MAP, note.map, note);
    await new Promise<void>(resolve => {
      jobs.onDone(() => {
        if (jobs.count.made + jobs.count.failed >= 350 || performance.now() - begin > budgetMs) resolve();
      });
      update();
    });
    jobs.know(GROUND_MAP, note.map, note);
    update();
    const elapsedMs = performance.now() - begin;
    console.log({ cells, done: jobs.count, paceMs, budgetMs, multiple: elapsedMs / paceMs, elapsedMs, items: index.size, firstMs: Object.fromEntries(firstMs) });
    expect(paceMs).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(budgetMs);
    expect(maps).toEqual([1, 1, 1, 1]);
    expect(placer.idle).toBe(true);
    expect(jobs.count).toEqual({ made: 350, failed: 0 });
    expect(index.size).toBe(27576);
  } finally {
    jobs.stop();
    await Promise.all(workers.map(w => w.terminate()));
  }
}, 120000);
