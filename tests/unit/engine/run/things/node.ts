import { parentPort } from 'node:worker_threads';
import { answer, type CrewCall, type CrewNews } from '../../../../../src/engine/run/jobs/crew';
import { placing } from '../../../../../src/engine/run/things/place';
import { takeMap, type MapNote } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { herb } from '../../../../../src/kinds/life/herb/world';
import { farWood } from '../../../../../src/kinds/life/forest-canopy/world';

declare global { var parts: Record<string, number> }

const work = answer([placing([tree, herb, farWood])]);
parentPort!.on('message', (data: CrewNews | CrewCall) => {
  if ('topic' in data) {
    takeMap(data.value as MapNote);
    return;
  }
  const start = performance.now();
  const { reply } = work(data);
  parentPort!.postMessage({ ...reply, ms: performance.now() - start, parts: globalThis.parts });
  globalThis.parts = {};
});
parentPort!.postMessage('ready');
