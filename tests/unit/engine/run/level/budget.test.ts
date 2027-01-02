import { expect, it } from 'vitest';
import { CELLS } from '../../../../../src/core/math/geometry/cube';
import { workerCrew, type CrewCall, type CrewNews, type CrewMessage, type CrewReply } from '../../../../../src/engine/run/jobs/crew';
import { GROUND_MAP } from '../../../../../src/engine/run/fields/near';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { cellsRound, Placer, placing, settingsOf } from '../../../../../src/engine/run/things/place';
import { cellKey } from '../../../../../src/engine/run/things/kind';
import { tree } from '../../../../../src/kinds/life/tree';
import { herb } from '../../../../../src/kinds/life/herb';
import { farWood } from '../../../../../src/kinds/life/forest-canopy';
import { filmGround } from '../../simulate/life/film-ground';
import { program, start } from '../things/worker';

it('shares the landing map and makes ground on demand on four workers', async () => {
  const { ground, note } = filmGround();
  const kinds = [tree, herb, farWood], source = placing(kinds);
  const layers = kinds.flatMap(kind => kind.place!.layers.flatMap((spec, layer) =>
    spec.applies && !spec.applies(ground.land) ? [] : [{ kind, layer, cells: cellsRound(ground, spec.cellM, spec.reachM) }]));
  const jobsNeeded = layers.reduce((sum, layer) => sum + layer.cells.length, 0);
  const code = await program('count'), workers = await Promise.all(Array.from({ length: 4 }, () => start(code)));
  const maps = workers.map(() => 0), worlds = workers.map(() => 0);
  let requested = 0, items = 0, pages = 0, sheets = 0, points = 0, outside = 0, causes = 0;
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
    worker.on('message', (data: CrewReply & { parts: Record<string, number>; made?: { items: unknown[] } }) => {
      if (!('error' in data)) items += data.made.items.length;
      worlds[hand]! += data.parts.worldN ?? 0;
      pages += data.parts.pageN ?? 0;
      sheets += data.parts.sheetN ?? 0;
      points += data.parts.pointN ?? 0;
      outside += 4 * (data.parts.outsideN ?? 0);
      causes += data.parts.causePointN ?? 0;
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
        if (!jobs.active) resolve();
      });
      update();
    });
    jobs.know(GROUND_MAP, note.map, note);
    update();
    expect(requested).toBe(jobsNeeded);
    expect(pages).toBeGreaterThan(0);
    expect(pages).toBeLessThanOrEqual(requested);
    expect(sheets).toBeGreaterThan(0);
    expect(sheets).toBeLessThanOrEqual(pages);
    // source: src/makers/land/planet-sites/living/ground/causes.ts makes the blocks that are asked for since d422ff2d7, so their own points are counted and not those of whole pages
    const asked = points - outside - causes;
    expect(asked).toBeGreaterThan(0);
    expect(asked).toBeLessThan(.55 * sheets * (CELLS + 1) ** 2);
    expect(worlds).toEqual([1, 1, 1, 1]);
    expect(maps).toEqual([1, 1, 1, 1]);
    expect(placer.idle).toBe(true);
    expect(jobs.count).toEqual({ made: jobsNeeded, failed: 0 });
    for (const { kind, layer, cells } of layers) {
      expect(placer.filled(kind, layer, ground.frame).map(cellKey).sort()).toEqual(
        cells.map(cell => cellKey({ ...cell, layer })).sort());
    }
    expect(items).toBeGreaterThan(0);
    expect(index.size).toBe(items);
  } finally {
    jobs.stop();
    await Promise.all(workers.map(w => w.terminate()));
  }
});
