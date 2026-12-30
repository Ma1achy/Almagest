// source: cloud/giant-descent src/noise.rs (n2, lump) and src/volume.rs (st)
import { smoothstep01 } from '../../../../../core/math/smooth';
import { noise } from '../../../../../makers/land/terrain/noise';

export interface Grain {
  flat(acrossKm: number, salt: number, eastKm: number, northKm: number): number;
  plane(eastWaveKm: number, northWaveKm: number, salt: number, eastKm: number, northKm: number): number;
  solid(eastWaveKm: number, northWaveKm: number, upWaveKm: number, upKm: number, salt: number, shear: number): number;
  raw(x: number, y: number, z: number, salt: number): number;
  moved(eastKm: number, northKm: number): Grain;
}

export const ramp = (a: number, b: number, x: number) => smoothstep01(a, b, x);
export const lump = (n: number) => 1.45 * Math.sqrt(Math.abs(n) ** 2 + 0.004) - 0.98;

// source: the spread of noise.rs's pn is 0.92 of this engine's noise, measured over 200 000 places.
const SPREAD = 0.92;

export function sphereGrain(seed: number, direction: readonly [number, number, number], radiusKm: number): Grain {
  const [x, y, z] = direction, across = Math.max(Math.hypot(x, y), 1e-9);
  const east = [-y / across, x / across, 0] as const, north = [-z * east[1], z * east[0], across] as const;
  const at = (eastKm: number, northKm: number): Grain => {
    const P = [0, 1, 2].map(k => radiusKm * direction[k]! + eastKm * east[k]! + northKm * north[k]!) as [number, number, number];
    const read = (lx: number, lz: number, salt: number, de: number, dn: number, upKm: number, up: number) => {
      const lift = upKm * up;
      return SPREAD * noise((P[0] + de * east[0] + dn * north[0] + lift * x) / lx, (P[1] + de * east[1] + dn * north[1] + lift * y) / lx,
        (P[2] + de * east[2] + dn * north[2] + lift * z) / lz, seed + salt);
    };
    return {
      flat: (l, salt, de, dn) => read(l, l, salt, de, dn, 0, 0),
      plane: (lx, ly, salt, de, dn) => read(lx, ly, salt, de, dn, 0, 0),
      solid: (lx, ly, lz, upKm, salt, shear) => read(lx, ly, salt, shear * radiusKm * z, 0, upKm, ly / lz),
      raw: (a, b, c, salt) => SPREAD * noise(a, b, c, seed + salt),
      moved: (de, dn) => at(eastKm + de, northKm + dn),
    };
  };
  return at(0, 0);
}
