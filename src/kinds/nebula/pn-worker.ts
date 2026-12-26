import { pnTexels } from './pn-map';
self.onmessage = (e: MessageEvent<{ job: number; id: number; n: number; m: number }>) => {
  const { job, id, n, m } = e.data, map = pnTexels(id, n, m);
  (self as unknown as Worker).postMessage({ job, ...map }, [map.texels.buffer, map.coarse.buffer]);
};
