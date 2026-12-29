// Writes a drawing down as SVG: the same galaxy, the same marks (export.ts).
import { generateGalaxyScene } from '../../makers/galaxy/procedural';
import { drawnScene } from './anchors';
import { drawnSvg, type SvgJob } from './export';
import { DRAWN } from './stage';
self.onmessage = ({ data }: MessageEvent<SvgJob>) => { self.postMessage(drawnSvg(data, drawnScene(generateGalaxyScene(data.params, { outflows: true }), DRAWN.anchors, ...data.count, data.sheets), data.sheets.strokes).svg); };
