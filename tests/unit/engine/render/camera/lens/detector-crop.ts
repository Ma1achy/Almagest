import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import type { LensPrescription } from '../../../../../../src/engine/render/camera/lens/prescription';
import type { Detector, pupilIntegral } from '../../../../../../src/engine/render/camera/lens/pupil-integral';
import { blit, drawText, makeCanvas, resizeBilinear } from '../../film/png';
import { runDefocusNative } from '../wgsl-chain-run';

type Image = ReturnType<typeof pupilIntegral>;

export function detectorCrop(lens: LensPrescription, focusDistanceM: number, fNumber: number, depthM: number,
  detector: Detector, exact: Image, sheet: ReturnType<typeof makeCanvas>, row: number) {
  const xs = [...exact.values()].flatMap(line => [...line.keys()]);
  const ys = [...exact.keys()];
  const xPx = 2 - Math.min(...xs);
  const yPx = 2 - Math.min(...ys);
  const width = Math.max(...xs) + xPx + 3;
  const height = Math.max(...ys) + yPx + 3;
  const axisPx = [xPx + detector.centerXPx, yPx + detector.centerYPx] as const;
  const sources = [{ xPx, yPx, depthM, fluxRgb: [1, 1, 1] as const }];
  const pixelScaleArcsec = detector.pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
  const settings = { width, height, stride: width, focusDistanceM, fNumber, axisPx, pixelScaleArcsec, bands: DEFAULT_VISIBLE_BANDS };
  const input = new Float32Array(width * height * 4);
  const depth = new Float32Array(input.length).fill(depthM);
  const { image, map } = runDefocusNative(input, depth, { lens, settings, sources }, 2, undefined, undefined, false);
  const reference = new Float32Array(input.length);
  for (const [y, line] of exact) {
    for (const [x, cell] of line) {
      reference.set([cell.red, cell.green, cell.blue], ((y + yPx) * width + x + xPx) * 4);
    }
  }
  const energy = [0, 0, 0];
  let difference = 0;
  let peak = 0;
  for (let i = 0; i < reference.length; i++) {
    if (i % 4 === 3) continue;
    peak = Math.max(peak, reference[i]!);
    energy[i % 4]! += image[i]!;
    difference += Math.abs(reference[i]! - image[i]!);
  }
  const zoom = Math.min(550 / width, 300 / height);
  const top = 50 + 350 * row;
  drawText(sheet, 'L1 ' + (100 * difference / 3).toFixed(2) + ' PERCENT   ' + width + ' X ' + height, 10, top, 2);
  for (const [column, data] of [reference, image].entries()) {
    const panel = makeCanvas(width, height);
    for (let i = 0; i < panel.rgb.length; i++) {
      panel.rgb[i] = Math.min(255, 255 * Math.sqrt(data[4 * Math.floor(i / 3) + i % 3]! / peak));
    }
    blit(sheet, resizeBilinear(panel, Math.round(zoom * width), Math.round(zoom * height)), 10 + column * 600, top + 26);
  }
  return { wgsl: difference / 3, count: map.splats.count, peak: map.splats.peak, bytes: map.lines.byteLength + map.splats.data.byteLength,
    lost: Math.max(...energy.map(value => Math.abs(1 - value))) };
}
