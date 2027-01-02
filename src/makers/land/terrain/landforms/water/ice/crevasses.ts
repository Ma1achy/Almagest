import { hash2D, noise2D } from '../region';

type Flow = (xM: number, yM: number) => [number, number, number];

// source: landforms-water view.ts cracks, measured temperate crevasses 20–30 m deep, 30–90 m spacing.
export function crevasseDepthM(xM: number, yM: number, cellM: number, flow: Flow) {
  let depthM = 0;
  for (let k = 0; k < 2; k++) {
    const spacing = k ? 26 : 58, aperture = k ? 1.5 : 3.6;
    if (cellM > aperture * 1.6) continue;
    const col = Math.floor(xM / spacing), row = Math.floor(yM / spacing);
    for (let j = row - 1; j <= row + 1; j++) for (let i = col - 1; i <= col + 1; i++) {
      const key = hash2D(i, j, 700 + k);
      const cx = (i + (key & 255) / 255) * spacing, cy = (j + ((key >>> 8) & 255) / 255) * spacing;
      const [p, q, extension] = flow(cx, cy);
      if (extension < 0.12 + 0.75 * ((key >>> 16) & 255) / 255) continue;
      const u = (xM - cx) * p + (yM - cy) * q, v = (yM - cy) * p - (xM - cx) * q;
      const length = spacing * (0.45 + 0.5 * extension), t = v / length;
      if (Math.abs(t) >= 1) continue;
      const bend = u + 0.10 * length * t * t - 0.9 * noise2D(v / 9, key & 63, 9);
      const width = aperture * (0.35 + 0.9 * extension) * (1 - t * t);
      const edge = Math.abs(bend) / width;
      if (edge < 1) depthM = Math.max(depthM, (k ? 9 : 24) * Math.min(1, width / 2) * (1 - edge ** 1.5));
    }
  }
  return depthM;
}
