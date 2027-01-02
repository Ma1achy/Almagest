import type { Footprint } from '../../../../../../src/engine/render/camera/lens/footprint';

export function spreadRadiusPx(field: readonly Footprint[]): number {
  let radius = 0;
  for (const { xPx, yPx, power } of field) {
    for (let i = 0; i < power.length; i++) {
      if (power[i]) radius = Math.max(radius, Math.abs(xPx[i]!), Math.abs(yPx[i]!));
    }
  }
  return radius;
}

// source: Hullin et al., Physically-Based Real-Time Lens Flare Rendering §4.1. A pupil cell transports fixed flux through its local Jacobian.
function integrateCells(ray: Footprint, stepPx: number, add: (x: number, y: number, power: number) => void) {
  const { gridSize, xPx, yPx, power } = ray;
  const count = gridSize * gridSize;
  for (let i = 0; i < power.length; i++) {
    if (!power[i]) continue;
    const x = xPx[i]! / stepPx;
    const y = yPx[i]! / stepPx;
    if (i >= count) {
      add(x, y, power[i]!);
      continue;
    }
    const left = i % gridSize && power[i - 1] ? i - 1 : i;
    const right = (i + 1) % gridSize && power[i + 1] ? i + 1 : i;
    const top = i >= gridSize && power[i - gridSize] ? i - gridSize : i;
    const bottom = i + gridSize < count && power[i + gridSize] ? i + gridSize : i;
    const across = Math.max(1, right - left) * stepPx;
    const down = Math.max(1, (bottom - top) / gridSize) * stepPx;
    const ax = (xPx[right]! - xPx[left]!) / across;
    const ay = (yPx[right]! - yPx[left]!) / across;
    const bx = (xPx[bottom]! - xPx[top]!) / down;
    const by = (yPx[bottom]! - yPx[top]!) / down;
    const side = Math.max(1, Math.ceil(Math.max(Math.hypot(ax, ay), Math.hypot(bx, by))));
    const portion = power[i]! / (side * side);
    for (let row = 0; row < side; row++) {
      const v = (row + 0.5) / side - 0.5;
      for (let col = 0; col < side; col++) {
        const u = (col + 0.5) / side - 0.5;
        add(x + ax * u + bx * v, y + ay * u + by * v, portion);
      }
    }
  }
}

export function stampRadius(field: readonly Footprint[], stepPx: number): number {
  let extent = 0;
  const measure = (x: number, y: number) => { extent = Math.max(extent, Math.abs(x), Math.abs(y)); };
  for (const ray of field) integrateCells(ray, stepPx, measure);
  return Math.ceil(extent);
}

export function stamp(field: readonly Footprint[], stepPx: number, radius: number, coverage = field): Float32Array {
  const size = 2 * radius + 1;
  const result = new Float32Array(size * size * 4);
  const sum = [0, 0, 0, 0];
  for (const opacity of [false, true]) {
    for (const ray of opacity ? coverage : field) {
      const rgb = ray.rgbWeight;
      const neutral = (rgb[0]! + rgb[1]! + rgb[2]!) / 3;
      integrateCells(ray, stepPx, (dx, dy, power) => {
        const x = radius + dx;
        const y = radius + dy;
        const left = Math.floor(x);
        const top = Math.floor(y);
        for (let j = top; j <= top + 1; j++) {
          for (let k = left; k <= left + 1; k++) {
            const share = power * (1 - Math.abs(x - k)) * (1 - Math.abs(y - j));
            if (share <= 0 || k < 0 || j < 0 || k >= size || j >= size) continue;
            const index = 4 * (j * size + k);
            for (let c = opacity ? 3 : 0; c < (opacity ? 4 : 3); c++) {
              const weight = share * (opacity ? neutral : rgb[c]!);
              sum[c]! += weight;
              result[index + c]! += weight;
            }
          }
        }
      });
    }
  }
  for (let i = 0; i < result.length; i += 4) {
    for (let c = 0; c < 4; c++) {
      if (sum[c]) result[i + c]! /= sum[c]!;
    }
  }
  return result;
}
