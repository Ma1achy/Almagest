/** Lays out rings and maps of weather away from the page (work.ts). */
import { buffersOf, layMap, layPiece, layRings, type MapJob, type RingJob } from './work';

self.onmessage = async ({ data: { id, rings, map, piece } }: MessageEvent<{ id: number; rings?: RingJob; map?: MapJob; piece?: ArrayBuffer }>) => {
  try { const made = rings ? layRings(rings) : piece ? await layPiece(piece) : await layMap(map!); self.postMessage({ id, made }, { transfer: buffersOf(made) }); }
  catch (e) { self.postMessage({ id, fault: String(e) }); }
};
