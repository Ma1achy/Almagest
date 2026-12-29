/** Lays out rings and maps of weather away from the page (work.ts). */
import { buffersOf, layMap, layRings, type MapJob, type RingJob } from './work';

self.onmessage = async ({ data: { id, rings, map } }: MessageEvent<{ id: number; rings?: RingJob; map?: MapJob }>) => {
  try { const made = rings ? layRings(rings) : await layMap(map!); self.postMessage({ id, made }, { transfer: buffersOf(made) }); }
  catch (e) { self.postMessage({ id, fault: String(e) }); }
};
