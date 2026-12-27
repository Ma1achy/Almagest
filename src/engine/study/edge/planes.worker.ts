import { edgeTexels } from './planes';
import { edgePlane, edgeShape } from '../edge-gas';
self.onmessage = (e: MessageEvent<{ k: number; z: number; W: number }>) => {
  const { k, z, W } = e.data, texels = edgeTexels(edgePlane(z, W), W * edgeShape(W).H);
  self.postMessage({ k, texels }, { transfer: [texels.buffer] });
};
