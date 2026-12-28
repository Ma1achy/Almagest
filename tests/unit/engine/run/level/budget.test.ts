import { expect, it } from 'vitest';
import { CELLS } from '../../../../../src/core/math/cube';
import { workerCrew, type CrewCall, type CrewNews, type CrewMessage, type CrewReply } from '../../../../../src/engine/run/jobs/crew';
import { GROUND_MAP } from '../../../../../src/engine/run/fields/near';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { cellsRound, Placer, placing, settingsOf } from '../../../../../src/engine/run/things/place';
import { tree } from '../../../../../src/kinds/life/tree';
import { herb } from '../../../../../src/kinds/life/herb';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { filmGround } from '../../simulate/life/film-ground';
import { program, start } from '../things/worker';

it('shares the landing map and makes ground on demand on four workers', async () => {
  const { ground, note } = filmGround();
  const kinds = [tree, herb, farWood], source = placing(kinds);
  const cells = kinds.map(k => k.place!.layers.reduce((n, l) => n + cellsRound(ground, l.cellM, l.reachM).length, 0));
  expect(cells.reduce((a, b) => a + b, 0)).toBe(749);
  const code = await program('count'), workers = await Promise.all(Array.from({ length: 4 }, () => start(code)));
  const maps = workers.map(() => 0), worlds = workers.map(() => 0);
  let requested = 0, pages = 0, sheets = 0, points = 0, outside = 0, causes = 0;
  let next = 0;
  const crew = workerCrew(() => {
    const hand = next++, worker = workers[hand]!;
    const port = {
      onmessage: null as ((e: { data: CrewMessage }) => void) | null,
      onerror: null as ((e: { message: string }) => void) | null,
      postMessage(call: CrewCall | CrewNews) {
        if ('id' in call) requested++;
        else if (call.topic === GROUND_MAP) maps[hand]!++;
        worker.postMessage(call);
      },
      terminate() { void worker.terminate(); },
    };
    worker.on('message', (data: CrewReply & { parts: Record<string, number> }) => {
      worlds[hand]! += data.parts.worldN ?? 0;
      pages += data.parts.pageN ?? 0;
      sheets += data.parts.sheetN ?? 0;
      points += data.parts.pointN ?? 0;
      outside += 4 * (data.parts.outsideN ?? 0);
      causes += data.parts.causeN ?? 0;
      port.onmessage?.({ data });
    });
    worker.on('error', (e: Error) => port.onerror?.(e));
    return port;
  }, workers.length);
  const jobs = new Jobs(crew), index = new ItemIndex(), placer = new Placer(index);
  const update = () => placer.update(kinds, [ground], k => settingsOf(k, { amount: 1 }), () => jobs, source);
  try {
    jobs.know(GROUND_MAP, note.map, note);
    await new Promise<void>(resolve => {
      jobs.onDone(() => {
        if (jobs.count.made + jobs.count.failed >= 429) resolve();
      });
      update();
    });
    jobs.know(GROUND_MAP, note.map, note);
    update();
    expect(requested).toBe(429);
    expect(pages).toBeGreaterThan(0);
    expect(pages).toBeLessThanOrEqual(requested);
    expect(sheets).toBeGreaterThan(0);
    expect(sheets).toBeLessThanOrEqual(pages);
    // source: src/makers/land/planet-sites/living/ground/causes.ts, 12 cells round a page
    const asked = points - outside - causes * (CELLS + 1 + 2 * 12) ** 2;
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(.55 * sheets * (CELLS + 1) ** 2);
    expect(worlds).toEqual([1, 1, 1, 1]);
    expect(maps).toEqual([1, 1, 1, 1]);
    expect(placer.idle).toBe(true);
    expect(jobs.count).toEqual({ made: 429, failed: 0 });
    expect(index.size).toBe(34133);
  } finally {
    jobs.stop();
    await Promise.all(workers.map(w => w.terminate()));
  }
}, 600000);
