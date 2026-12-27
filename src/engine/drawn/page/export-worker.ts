// Writes a drawing down as SVG: the same galaxy, the same marks (export.ts).
import { generateProceduralSplats } from '../../../makers/galaxy/presets/procedural/index';
import { drawnScene } from '../placement/anchors';
import { drawnSvg, type SvgJob } from './export';
import { DRAWN } from '../paint/stage';
self.onmessage = ({ data }: MessageEvent<SvgJob>) => { self.postMessage(drawnSvg(data, drawnScene(generateProceduralSplats(data.params), DRAWN.anchors, ...data.count, data.sheets), data.sheets.strokes).svg); };
