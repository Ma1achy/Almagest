import { ARCSEC_PER_RADIAN, DEFAULT_VISIBLE_BANDS } from '../../../../../../src/engine/render/camera/capture/input';
import { dense as trace } from './dense';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { runDefocusNative } from '../wgsl-chain-run';

export const lenses = [
  ['double-gauss-50', 0.8], ['retrofocus-24', 0.3], ['telephoto-135', 3],
  ['petzval-85', 1.5], ['mirror-500', 14],
] as const;

export const width = 193;
export const height = 129;
export const center = (width * height - 1) / 2;
export const lamps = [0, 0.5, 0.875];

export function bench(id: string, focusDistanceM: number, stopped: boolean) {
  const lens = LENS_PRESCRIPTIONS[id]!;
  const fNumber = stopped ? Math.min(lens.fNumberRange[1], 2 * lens.fNumberRange[0]) : lens.fNumberRange[0];
  const pitchMm = lens.sensorWidthMm / (width - 1);
  const pixelScaleArcsec = pitchMm * ARCSEC_PER_RADIAN / lens.nominalFocalLengthMm;
  const settings = { width, height, stride: width, pixelScaleArcsec, focusDistanceM, fNumber, bands: DEFAULT_VISIBLE_BANDS };
  const inputs = new Float32Array(width * height * 4);
  const indices = lamps.map(f => center * (1 + f));
  for (const index of indices) inputs.set([1, 1, 1], 4 * index);
  function measure(depthM: number) {
    const sources = indices.map(index => ({
      xPx: index % width, yPx: Math.floor(index / width), depthM, fluxRgb: [1, 1, 1] as const,
    }));
    const { image: quick, map } = runDefocusNative(inputs, new Float32Array(inputs.length).fill(depthM), { lens, settings, sources }, 2);
    const dense = new Float32Array(quick.length);
    for (const point of sources) {
      const image = trace(lens, width, height, pixelScaleArcsec, fNumber, focusDistanceM, point, 128);
      for (const [y, row] of image) {
        for (const [x, cell] of row) {
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          const i = (y * width + x) * 4;
          dense[i]! += cell.red;
          dense[i + 1]! += cell.green;
          dense[i + 2]! += cell.blue;
        }
      }
    }
    const cost = {
      rays: map.rays, contributions: map.splats.count, peak: map.splats.peak,
      bytes: map.lines.byteLength + map.splats.data.byteLength,
    };
    return { quick, dense, cost, errors: indices.map((index, n) => {
      let delta = 0;
      let energy = 0;
      for (let i = 0; i < width * height; i++) {
        const dx = i % width - index % width;
        const dy = Math.floor(i / width) - Math.floor(index / width);
        const nearest = indices.every(j => dx ** 2 + dy ** 2 <= (i % width - j % width) ** 2 +
          (Math.floor(i / width) - Math.floor(j / width)) ** 2);
        if (!nearest) continue;
        for (let c = 0; c < 3; c++) {
          delta += Math.abs(dense[i * 4 + c]! - quick[i * 4 + c]!);
          energy += dense[i * 4 + c]!;
        }
      }
      return { field: lamps[n], error: delta / energy };
    }) };
  }
  return { fNumber, measure };
}
