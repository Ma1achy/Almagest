// Makes the lists of near-groups.ts off the main thread. The first message is the scene; each later one asks for the list of a view.
import { NearStars, type NearInput, type NearView } from './near-groups';
export interface NearRequest { view: NearView; /** A list no longer needed, to write into. */ out?: Float32Array<ArrayBuffer> }
let stars: NearStars;
self.onmessage = ({ data }: MessageEvent<NearInput | NearRequest>) => {
  if ('rows' in data) { stars = new NearStars(data); return; }
  const list = stars.list(data.view, data.out);
  self.postMessage(list, { transfer: [list.records.buffer] });
};
