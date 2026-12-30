// source: small-angle forward-scatter underwater PSF blur (0.35, 1.3, 3.8 deg from Petzold 1972 shares); underwater/planet-ocean/src/dive/trace.rs blur().

const FORWARD_BLUR_BANDS: readonly (readonly [number, number])[] = [
  [0.35, 0.42],
  [1.3, 0.30],
  [3.8, 0.28],
];

function boxBlurPassRgb(data: Float32Array, scratch: Float32Array, width: number, height: number, radius: number): void {
  const invSpan = 1 / (2 * radius + 1);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let x = -radius; x <= radius; x++) {
      const cx = Math.max(0, Math.min(width - 1, x));
      const o = 3 * (row + cx);
      sr += data[o]!;
      sg += data[o + 1]!;
      sb += data[o + 2]!;
    }
    for (let x = 0; x < width; x++) {
      const dst = 3 * (row + x);
      scratch[dst] = sr * invSpan;
      scratch[dst + 1] = sg * invSpan;
      scratch[dst + 2] = sb * invSpan;
      const addX = Math.min(width - 1, x + radius + 1);
      const subX = Math.max(0, x - radius);
      const oAdd = 3 * (row + addX);
      const oSub = 3 * (row + subX);
      sr += data[oAdd]! - data[oSub]!;
      sg += data[oAdd + 1]! - data[oSub + 1]!;
      sb += data[oAdd + 2]! - data[oSub + 2]!;
    }
  }
  for (let x = 0; x < width; x++) {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let y = -radius; y <= radius; y++) {
      const cy = Math.max(0, Math.min(height - 1, y));
      const o = 3 * (cy * width + x);
      sr += scratch[o]!;
      sg += scratch[o + 1]!;
      sb += scratch[o + 2]!;
    }
    for (let y = 0; y < height; y++) {
      const dst = 3 * (y * width + x);
      data[dst] = sr * invSpan;
      data[dst + 1] = sg * invSpan;
      data[dst + 2] = sb * invSpan;
      const addY = Math.min(height - 1, y + radius + 1);
      const subY = Math.max(0, y - radius);
      const oAdd = 3 * (addY * width + x);
      const oSub = 3 * (subY * width + x);
      sr += scratch[oAdd]! - scratch[oSub]!;
      sg += scratch[oAdd + 1]! - scratch[oSub + 1]!;
      sb += scratch[oAdd + 2]! - scratch[oSub + 2]!;
    }
  }
}

export function applyForwardScatterBlurRgb(
  softRgb: Float32Array,
  width: number,
  height: number,
  pixelAngleRad: number,
): Float32Array {
  const total = new Float32Array(softRgb.length);
  const work = new Float32Array(softRgb.length);
  const scratch = new Float32Array(softRgb.length);
  for (const [deg, share] of FORWARD_BLUR_BANDS) {
    work.set(softRgb);
    const radius = Math.max(1, Math.round((((deg * Math.PI) / 180) / Math.max(1e-6, pixelAngleRad)) * 0.5));
    for (let pass = 0; pass < 3; pass++) boxBlurPassRgb(work, scratch, width, height, radius);
    for (let i = 0; i < total.length; i++) total[i]! += work[i]! * share;
  }
  return total;
}
