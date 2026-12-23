/** Makes pages of ground. Each job says all that its page depends on. */
import { makePage } from './page';
import { world, type Land, type World } from './relief';

export interface PageJob { land: Land; radiusM: number; face: number; level: number; i: number; j: number; /** where the store keeps it */ slot: number }
let last: World | undefined, key = '';
self.onmessage = ({ data }: MessageEvent<PageJob>) => {
  const k = JSON.stringify([data.land, data.radiusM]);
  if (k !== key) { last = world(data.land, data.radiusM); key = k; }
  const t = performance.now(), page = makePage(last!, data.face, data.level, data.i, data.j);
  self.postMessage({ job: data, page, ms: performance.now() - t }, { transfer: [page.height, page.share, page.state, page.cover, page.horizon, page.rest].map(x => x.buffer) });
};
