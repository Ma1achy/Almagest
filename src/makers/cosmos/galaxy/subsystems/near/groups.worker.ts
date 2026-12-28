import { NearStars, type NearInput, type NearView } from './stars';
export interface NearRequest { view: NearView;   out?: Float32Array<ArrayBuffer> }
let stars: NearStars;
self.onmessage = ({ data }: MessageEvent<NearInput | NearRequest>) => {
  if ('rows' in data) { stars = new NearStars(data); return; }
  const list = stars.list(data.view, data.out);
  self.postMessage(list, { transfer: [list.records.buffer] });
};
