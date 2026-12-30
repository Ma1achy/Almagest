import { picturePath } from '../../../../helpers/picture-path';
import { expect, it } from 'vitest';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { blit, drawText, makeCanvas, resizeBilinear, writePng } from '../../film/png';
import { bench, height, lenses, width } from './bench';

for (const [id, focusM] of lenses) {
  it.runIf(process.env.LENS_CHECK)(`compares ${id} with dense pupil samples on both sides of focus`, async () => {
    const [wide, limit] = LENS_PRESCRIPTIONS[id]!.fNumberRange;
    const stops = wide === limit ? [false] : [false, true];
    const sheet = makeCanvas(1200, stops.length * 848 + 50);
    drawText(sheet, 'CHECK  ' + id.toUpperCase() + '    DENSE 128 X 128                    WGSL', 12, 10, 3);
    let row = 0;
    for (const stopped of stops) {
      const { measure, ...cost } = bench(id, focusM, stopped);
      for (const depthM of [focusM * 0.6, focusM * 10]) {
        const { quick, dense, errors, cost: work } = measure(depthM);
        const y = 50 + 424 * row++;
        const difference = errors.map(e => Math.round(100 * e.error));
        drawText(sheet, 'F' + cost.fNumber + '   ' + depthM.toFixed(2) + 'M   L1 PERCENT   ' + difference.join('   '), 12, y);
        for (const [column, data] of [dense, quick].entries()) {
          const patch = makeCanvas(width, height);
          for (let i = 0; i < width * height; i++) {
            for (let c = 0; c < 3; c++) {
              patch.rgb[3 * i + c] = Math.min(255, Math.round(255 * Math.sqrt(data[4 * i + c]! * 12)));
            }
          }
          blit(sheet, resizeBilinear(patch, width * 3, height * 3), column * 600 + 10, y + 24);
        }
        console.log(JSON.stringify({ id, focusM, depthM, ...cost, ...work, difference }));
        expect(errors.every(e => Number.isFinite(e.error))).toBe(true);
        await new Promise<void>(resolve => setImmediate(resolve));
      }
    }
    const path = picturePath('CHECK-' + id + '.png');
    if (path) writePng(path, sheet);
  });
}
