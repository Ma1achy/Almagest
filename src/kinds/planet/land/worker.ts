/** Makes pages of ground. Each job says all that its page depends on. */
import '../../../makers/alien/ossar-code';
import { samplePatch } from './patch';
import { makePage } from './page';
import { world, type Land, type World } from './relief';
import { takeMap, type MapNote } from '../living/relief';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number }
/** The last few worlds: a planet and its moons are asked for in turn. */
const worlds = new Map<string, World>();
self.onmessage = ({ data }: MessageEvent<{ id: number; job: PageJob; side?: number } | MapNote>) => {
  if ('map' in data) { takeMap(data); return; }
  const { id, job } = data;
  try {
    const k = JSON.stringify([job.land, job.radiusM]), w = worlds.get(k) ?? world(job.land, job.radiusM);
    worlds.delete(k); worlds.set(k, w);
    if (worlds.size > 4) worlds.delete(worlds.keys().next().value!);
    const t = performance.now();
    const page = data.side ? samplePatch(w, job, data.side) : makePage(w, job.face, job.level, job.i, job.j);
    const transfer = Object.values(page).filter(ArrayBuffer.isView).map(x => x.buffer);
    self.postMessage({ id, page, ms: performance.now() - t }, { transfer });
  } catch (e) { self.postMessage({ id, error: e instanceof Error ? e.stack ?? e.message : String(e) }); }
};
