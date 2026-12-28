import { spacePixels, type SpaceAsk, type SpaceTold } from './pixels';

if (!globalThis.document && typeof globalThis.postMessage === 'function') {
  globalThis.onmessage = ({ data }: MessageEvent<SpaceAsk>) => {
    const rays = spacePixels(data.view, data.ways);
    const reply: SpaceTold = { id: data.id, rays };
    globalThis.postMessage(reply, { transfer: rays ? [rays.buffer] : [] });
  };
}
