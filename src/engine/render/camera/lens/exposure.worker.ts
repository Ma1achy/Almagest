import { exposureMap, type LensJob } from './defocus';

self.onmessage = ({ data }: MessageEvent<LensJob>) => {
  for (const coarse of [true, false]) {
    const answer = exposureMap(data, coarse);
    const transfer = answer.ok ? [answer.value.lines.buffer, answer.value.splats.data.buffer] : [];
    self.postMessage({ answer, coarse }, { transfer });
    if (!answer.ok) break;
  }
};
