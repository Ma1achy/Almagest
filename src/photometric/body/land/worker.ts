/** Makes pages of ground. Each job says all that its page depends on. */
import { makePage } from './page';
import { world, type Land, type World } from './relief';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number }
/** The last few worlds: a planet and its moons are asked for in turn. */
const worlds = new Map<string, World>();
self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: PageJob }>) => {
  try {
    const k = JSON.stringify([job.land, job.radiusM]), w = worlds.get(k) ?? world(job.land, job.radiusM);
    worlds.delete(k); worlds.set(k, w);
    if (worlds.size > 4) worlds.delete(worlds.keys().next().value!);
    const t = performance.now(), page = makePage(w, job.face, job.level, job.i, job.j);
    self.postMessage({ id, page, ms: performance.now() - t }, { transfer: [page.height, page.share, page.state, page.cover, page.horizon, page.rest].map(x => x.buffer) });
  } catch (e) { self.postMessage({ id, error: e instanceof Error ? e.stack ?? e.message : String(e) }); }
};
