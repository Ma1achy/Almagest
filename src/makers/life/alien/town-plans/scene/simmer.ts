// source: cloud/other-peoples f08aa4ddc other-peoples/scene-thrum.ts
import { Mesh, Rand, type Scene, UNIT, type Vector3, mix, noise, sat, smooth } from '../../living-ground/kit.ts';
import { type Site, ground } from '../../living-ground/place.ts';
import type { palette } from '../dress.ts';
import type { Lot, Town } from '../grow.ts';
import { raise } from '../raise.ts';
import { cord } from '../shape.ts';

export const SIMMER = {
  name: 'simmer',
  seed: 606,
  radius: 6.9e6,
  g: 7.4,
  stars: [{ flux: 1650, teff: 5300 }],
  day: 1.4e5,
  locked: false,
  p0: 1.25e6,
  air: 11.6,
  T: 38,
  swing: 4,
  wet: 0.6,
  wind: 0.15,
  solvent: 'water' as const,
  field: 1,
};

const LAND: Site = {
  seed: 606,
  cover: 0,
  at: (x, y) => {
    const f = (a: number, b: number) =>
      260 * noise(a / 5200, b / 5200, 1, 606) +
      90 * noise(a / 1500, b / 1500, 2, 606) +
      24 * noise(a / 380, b / 380, 3, 606);
    const e = 40;
    return {
      z: f(x, y),
      gx: (f(x + e, y) - f(x - e, y)) / (2 * e),
      gy: (f(x, y + e) - f(x, y - e)) / (2 * e),
      T: 38,
      wet: 0.5,
      soil: 0.7,
    };
  },
};

export function below(sc: Scene, eye: Vector3): void {
  ground(sc, LAND, {
    eye,
    reach: 26000,
    n: 420,
    bump: 0.5,
    colour: (x, y, p) => {
      const g = sat(0.5 + 0.9 * noise(x / 2100, y / 2100, 5, 6) + 0.5 * noise(x / 420, y / 420, 6, 6));
      const low = smooth(40, -90, p.z);
      return [
        mix(mix(0.16, 0.075, g), 0.035, low),
        mix(mix(0.115, 0.085, g), 0.045, low),
        mix(mix(0.07, 0.030, g), 0.045, low),
      ];
    },
  });
}

export function city(
  sc: Scene,
  t: Town,
  P: ReturnType<typeof palette>,
  eye: Vector3,
  fov: number,
  keep?: (l: Lot) => boolean,
): void {
  raise(sc, t, P, {
    eye,
    pix: 2 * Math.tan(fov * Math.PI / 360) / 1600,
    keep,
    fine: 1.2,
    at: l => [l.x, l.y, l.z],
  });
  const M = new Mesh();
  const R = new Rand(3);
  for (const a of t.lots) {
    for (const b of t.lots) {
      if (a.id < b.id && Math.hypot(a.x - b.x, a.y - b.y) < (a.size + b.size) * 1.02) {
        for (let k = 0; k < 4; k++) {
          const u = (q: Lot, w: Lot, h: number): Vector3 => {
            const d = Math.atan2(w.y - q.y, w.x - q.x) + (R.u() - 0.5) * 0.9;
            return [q.x + 0.80 * q.size * Math.cos(d), q.y + 0.80 * q.size * Math.sin(d), q.z + q.high * h];
          };
          cord(M, u(a, b, 0.05 + 0.1 * k), u(b, a, 0.05 + 0.1 * k), 6, 0.35, P.metal, 4, 10);
        }
      }
    }
  }
  sc.put(sc.single(M), UNIT);
}
