import { generateProceduralSplats } from '../../../../makers/galaxy/presets/procedural/index';
import { drawnScene } from '../placement/anchors';
import { drawnSvg, type SvgJob } from './export';
import { DRAWN } from '../records';
self.onmessage = ({ data }: MessageEvent<SvgJob>) => { self.postMessage(drawnSvg(data, drawnScene(generateProceduralSplats(data.params), DRAWN.anchors, ...data.count, data.sheets), data.sheets.strokes).svg); };
