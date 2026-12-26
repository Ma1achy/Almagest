import { makePortrait, type PortraitJob, type SceneJob } from './map-portrait';

self.onmessage = ({ data }: MessageEvent<PortraitJob | SceneJob>) => {
  const face = makePortrait(data);
  const buffers = [...face.tiles.values()].flat().map(t => t.buffer);
  if (face.skin) buffers.push(face.skin.buffer);
  if (face.rings) buffers.push(face.rings.buffer);
  self.postMessage({ id: data.id, face }, { transfer: buffers });
};
