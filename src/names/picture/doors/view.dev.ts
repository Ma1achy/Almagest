import { flatPanel } from '../../../engine/render/debug-picture/cells';
import { SCREEN } from '../../../engine/render/debug-picture/scene';
import type { OpenWorld } from '../../../engine/render/level/open-world';
import { tileSize } from '../read/mark';
import { ALPHA_BLOCK_PX } from './overlay';

const WATERMARK_BLUE = 0x8cff9c40;
const ALPHA_GREEN = 0xb480d640;

export function doorsMarksView(): OpenWorld {
  return {
    roots: [],
    levels: () => ({}),
    drawView(out, view, request) {
      if (view !== 'marks') return;
      const { width, height } = request.camera;
      const period = Math.round(tileSize(width, height));
      if (period >= 8) {
        for (let x = period; x < width; x += period) out.line(SCREEN, [x, 0, 0], [x, height, 0], WATERMARK_BLUE);
        for (let y = period; y < height; y += period) out.line(SCREEN, [0, y, 0], [width, y, 0], WATERMARK_BLUE);
      }
      const blocksX = Math.floor(width / ALPHA_BLOCK_PX);
      const blocksY = Math.floor(height / ALPHA_BLOCK_PX);
      for (let by = 0; by < blocksY; by++) {
        for (let bx = 0; bx < blocksX; bx++) {
          const x0 = bx * ALPHA_BLOCK_PX;
          const y0 = by * ALPHA_BLOCK_PX;
          out.line(SCREEN, [x0, y0, 0], [x0 + 8, y0, 0], ALPHA_GREEN);
          out.line(SCREEN, [x0, y0, 0], [x0, y0 + 8, 0], ALPHA_GREEN);
        }
      }
      flatPanel(out, width, height, [
        { text: `Door marks   ${width}x${height} px`, colour: 0xff26a8ff },
        { text: `Watermark tile period ${period} px (blue)   Alpha blocks ${blocksX * blocksY} at ${ALPHA_BLOCK_PX} px (green)` },
      ]);
    },
  };
}
