/** Lays clouds and light inside a giant away from the page (work.ts). */
import { buffersOf } from '../photometric/body/giants/work';
import { deepWork, type DeepAsk } from './work';

self.onmessage = ({ data: { id, ask } }: MessageEvent<{ id: number; ask: DeepAsk }>) => { deepWork(ask).then(made => { self.postMessage({ id, made }, { transfer: buffersOf(made) }); }, (e: unknown) => { self.postMessage({ id, fault: String(e) }); }); };
