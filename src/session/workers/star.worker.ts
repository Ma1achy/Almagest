import { failed, succeeded } from '../../core/result';
import { StarField } from '../../search/distance/far';
import type { NumberedStar } from '../galaxy/numbered-star';

self.onmessage = ({ data: { params, galaxySeed, star } }: MessageEvent<NumberedStar>) => {
  const found = new StarField(params, galaxySeed).star(star);
  self.postMessage(found ? succeeded(found) : failed({ kind: 'no-star' }));
};
