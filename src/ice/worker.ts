/** Lays pieces of a ring away from the page (work.ts). */
import { layIce, type IceJob } from './work';

self.onmessage = ({ data: { id, job } }: MessageEvent<{ id: number; job: IceJob }>) => { try { const made = layIce(job); self.postMessage({ id, made }, { transfer: [made.words.buffer] }); } catch (e) { self.postMessage({ id, fault: String(e) }); } };
