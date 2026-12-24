// Makes the anchors off the main thread: the same records as the picture's, from the same parameters.
import { generateProceduralSplats } from '../procedural';
import type { ProceduralGalaxyParams } from '../types';
import { drawnScene } from './anchors';
import { oilRecords } from './oil';
export interface AnchorRequest { key: string; params: ProceduralGalaxyParams; count: number; dots: number; stars: number }
self.onmessage = ({ data }: MessageEvent<AnchorRequest>) => {
  const scene = drawnScene(generateProceduralSplats(data.params), data.count, data.dots, data.stars), a = scene.anchors;
  scene.oil = oilRecords(a);
  self.postMessage({ key: data.key, scene }, { transfer: [a.x, a.y, a.z, a.rank, a.big, a.heat, a.id, scene.face, scene.star, scene.oil.data, scene.pencil!.data].map(v => v.buffer as ArrayBuffer) });
};
