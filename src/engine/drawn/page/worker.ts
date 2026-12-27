// Makes the anchors off the main thread: the same records as the picture's, from the same parameters.
import { generateProceduralSplats } from '../../../makers/galaxy/presets/procedural/index';
import type { ProceduralGalaxyParams } from '../../../makers/galaxy/types';
import { drawnScene } from '../placement/anchors';
import type { FirstSheets } from '../lines/galaxy/scene';
import { oilRecords } from '../paint/oil';
export interface AnchorRequest { key: string; params: ProceduralGalaxyParams; count: number; dots: number; stars: number; /** The first engine's sheets. */ sheets?: FirstSheets }
self.onmessage = ({ data }: MessageEvent<AnchorRequest>) => {
  const scene = drawnScene(generateProceduralSplats(data.params), data.count, data.dots, data.stars, data.sheets), a = scene.anchors;
  scene.oil = oilRecords(a);
  self.postMessage({ key: data.key, scene }, { transfer: [a.x, a.y, a.z, a.rank, a.big, a.heat, a.id, scene.face, scene.star, scene.oil.data, ...(scene.back ? [scene.back, scene.laid!] : []), scene.pencil!.data].map(v => v.buffer as ArrayBuffer) });
};
