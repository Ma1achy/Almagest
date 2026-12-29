/** Lays out rings and maps of weather away from the page (work.ts). */
import { buffersOf, layMap, layPiece, layRings, type MapJob, type RingJob } from './work';
import { readDebris, readLine } from '../rings/debris';

self.onmessage = async ({ data: { id, rings, map, piece, debris, line } }: MessageEvent<{ id: number; rings?: RingJob; map?: MapJob; piece?: ArrayBuffer; debris?: ArrayBuffer; line?: ArrayBuffer }>) => {
  try { const made = rings ? layRings(rings) : piece ? await layPiece(piece) : debris ? await readDebris(debris) : line ? await readLine(line) : await layMap(map!); self.postMessage({ id, made }, { transfer: buffersOf(made) }); }
  catch (e) { self.postMessage({ id, fault: String(e) }); }
};
