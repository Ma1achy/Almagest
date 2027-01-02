import { writePng } from '../../../../../tools/cli/png.mjs';
import { linearToSrgbScalar } from '../../../../../src/core/physics/light/srgb.twin';
import { skyBandsUm, skyRgb } from '../../../../../src/engine/render/light/sky/bands';
import { bandFromUm, blackBodySurfaceWatts } from '../../../../../src/core/physics/light/spectrum/bands';
import { valueOf } from '../../../names/value';
import { stampLabel } from './label';

export function phaseChart(file: string, values: Float32Array) {
  const width = 1240, height = 790, margin = 185;
  const rgb = new Uint8Array(3 * width * height);
  const flux = skyBandsUm.map(um => blackBodySurfaceWatts(valueOf(bandFromUm(um - 0.0005, um + 0.0005, 'sky')), 5772, 1).watts);
  const channel = (i: number, c: number) => skyRgb.reduce((total, band, k) => total + band[c]! * flux[k]! * values[4 * i + k]!, 0);
  stampLabel(rgb, width, height, 'CHECK   ICE  /  5772 K     RADIUS AND SPREAD     SCATTERING ANGLE IN DEGREES', 12, 4, 2);
  for (let row = 0; row < 9; row++) {
    const y = 80 + row * 78;
    stampLabel(rgb, width, height, [2, 5, 10][Math.floor(row / 3)] + ' UM  ' + [5, 15, 30][row % 3] + ' PCT', 4, y + 20, 2);
    for (let x = 0; x < 1024; x++) {
      const colour = [0, 1, 2].map(c => channel(row * 1024 + x, c));
      const peak = Math.max(...colour);
      for (let j = y; j < y + 70; j++) for (let c = 0; c < 3; c++)
        rgb[3 * (j * width + x + margin) + c] = Math.round(255 * linearToSrgbScalar(colour[c]! / peak));
    }
  }
  for (let i = 0; i <= 10; i++) {
    const x = margin + Math.round(i * 1023 / 10);
    stampLabel(rgb, width, height, String(2 * i), x - 12, 42, 2);
  }
  writePng(file, width, height, rgb);
}
