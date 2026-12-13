import { generateProceduralSplats, type GeneratedSplatBuffers } from './procedural';
import { CameraStarfieldRefiner } from './subsystems/camera-starfield';
import type { ProceduralGalaxyParams } from './types';

export interface PreparedScene {
  key: string;
  data: GeneratedSplatBuffers;
  stars?: Float32Array<ArrayBuffer>;
}

self.onmessage = (event: MessageEvent<{key: string; reuseStars: boolean; params: ProceduralGalaxyParams}>) => {
  const {key, params} = event.data;
  const data = generateProceduralSplats(params);
  const stars = event.data.reuseStars ? undefined :
    new CameraStarfieldRefiner(false, 0, 0).setModel(
      key, data.structureCtx, data.resolvedStarLum1e6LsunR,
    ).baseStars;
  // Arrays are owned by the receiving renderer after this call. Structure
  // tables use the same plain-data lookup path as the LOD worker.
  const result: PreparedScene = {key, data, stars};
  const transfer = [data.splats.buffer, data.residuals.buffer];
  if (stars) transfer.push(stars.buffer);
  self.postMessage(result, {transfer});
};
