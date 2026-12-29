import { parentPort } from 'node:worker_threads';
import { answer, type CrewCall, type CrewNews } from '../../../src/engine/crew';
import { placing } from '../../../src/engine/place';
import { sheet, world } from '../../../src/kinds/planet/land/relief';
import { takeMap, type MapNote } from '../../../src/kinds/planet/living/relief';
import { tree } from '../../../src/kinds/tree';
import { herb } from '../../../src/kinds/herb';
import { farWood } from '../../../src/kinds/far-wood';

const work = answer([placing([tree, herb, farWood])]);
parentPort!.on('message', (data: CrewNews | CrewCall | { pace: number; from: number }) => {
  if ('pace' in data) {
    const dry = world({ seed: 1, gravity: 9.81, oldestGyr: 4 }, 6.371e6);
    let sum = 0;
    for (let i = 0; i < data.pace; i++) {
      const k = data.from + i;
      sum += sheet(dry, k % 6, 12, k * 64, k * 64, 65, 65).h[0]!;
    }
    parentPort!.postMessage({ paced: sum });
    return;
  }
  if ('topic' in data) {
    takeMap(data.value as MapNote);
    return;
  }
  const start = performance.now();
  const { reply } = work(data);
  parentPort!.postMessage({ ...reply, ms: performance.now() - start, parts: (globalThis as any).parts });
  (globalThis as any).parts = {};
});
parentPort!.postMessage('ready');
