import * as det from '../../../../core/math/det';
import { Mesh, Rand, TAU, type Vector3, dot, mix, noise, resmooth, sat, scale } from '../kit';

export function cutStone(seed: number, round: number, n: number, material: number): Mesh {
  const random = new Rand(seed * 77 + 5), mesh = new Mesh();
  const planes = Array.from({ length: 15 }, () => ({ normal: random.dir(), height: 0.32 + 0.22 * random.u() }));
  const stretch: Vector3 = [0.7 + 0.5 * random.u(), 0.8 + 0.3 * random.u(), 0.5 + 0.35 * random.u()];
  const k = 0.012 + 0.10 * round, width = 2 * n + 1;
  for (let j = 0; j <= n; j++) {
    const t = Math.PI * j / n, sin = det.sin(t), cos = det.cos(t);
    for (let i = 0; i <= 2 * n; i++) {
      const a = TAU * (i % (2 * n)) / (2 * n);
      const d: Vector3 = [sin * det.cos(a), sin * det.sin(a), cos];
      let r = 0.55;
      for (const plane of planes) {
        const q = dot(d, plane.normal);
        if (q > 0.05) {
          const h = plane.height / q, w = sat(0.5 + 0.5 * (h - r) / k);
          r = mix(h, r, w) - k * w * (1 - w);
        }
      }
      r *= 1 + 0.03 * noise(d[0] * 3, d[1] * 3, d[2] * 3, seed) + 0.010 * noise(d[0] * 11, d[1] * 11, d[2] * 11, seed);
      const point: Vector3 = [d[0] * r * stretch[0], d[1] * r * stretch[1], d[2] * r * stretch[2]];
      mesh.vert(point, d, i / n, j / n, scale([1, 1, 1], 0.9 + 0.2 * random.u() * 0.3));
    }
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < 2 * n; i++) {
    const a = j * width + i;
    mesh.tri(a, a + 1, a + width + 1, material);
    mesh.tri(a, a + width + 1, a + width, material);
  }
  resmooth(mesh);
  return mesh;
}
