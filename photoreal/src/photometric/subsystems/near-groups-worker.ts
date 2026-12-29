// Makes the lists of near-groups.ts off the main thread. The first message is the scene; each later one asks for the list from a place.
import { NearStars, type NearInput } from './near-groups';
export interface NearRequest { eye: number[]; /** A list no longer needed, to write into. */ out?: Float32Array<ArrayBuffer> }
let stars: NearStars;
self.onmessage = ({ data }: MessageEvent<NearInput | NearRequest>) => {
  if ('rows' in data) { stars = new NearStars(data); return; }
  const list = stars.list(data.eye, data.out);
  self.postMessage(list, { transfer: [list.records.buffer] });
};
