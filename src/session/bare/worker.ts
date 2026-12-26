import type { BareMessage, BareRequest } from '../../engine/bare-choice';
import type { News } from './parts';
import type { FlatChange } from '../../universe/flat-catalogue';
import { BareSelection } from './selection';

const selection = new BareSelection((page, map) => {
  const news = page || map ? { page, map } satisfies News : undefined;
  self.postMessage({ wake: true, news } satisfies BareMessage);
});

self.onmessage = ({ data }: MessageEvent<BareRequest | FlatChange>) => {
  if ('positions' in data) { selection.catalogue.stage(data); return; }
  const { result, transfer } = selection.answer(data);
  self.postMessage(result, { transfer });
};
