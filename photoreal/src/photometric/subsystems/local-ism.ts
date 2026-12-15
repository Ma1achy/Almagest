// The Sun's neighbourhood for scenes with `localIsm` > 0: the Local Bubble,
// a cavity of hot gas the dust march carves around the Sun (dust-volume.ts).
// Without it the sky toward the Galactic poles shows the tails of the
// nearest disc packets (A_V 0.27 north, 0.07 south against Planck's 0.02-0.04).
// Data and sources: physics/data/local-ism.json; the Sun from milky-way.ts.
// The named nearby complexes (Oph, Pipe, CrA, Taurus, Aquila Rift...) sit at
// their measured distances, sizes and Planck columns (localClouds): within
// 0.5 kpc of the Sun they cover tens of degrees of the sky above |b| ~ 5 deg,
// which no disc statistics reproduce. They are 1-30 pc across, under the
// finest clipmap voxel (18 pc in the Milky Way, 8 deg at 140 pc), so the
// march integrates each one's Gaussian column along the ray exactly
// (dust-volume-march.wgsl, dv_clouds) instead of depositing it.
import { params as gas } from '../physics/data/params';
import localIsm from '../physics/data/local-ism.json';
import { MILKY_WAY, galacticDirection } from '../milky-way';

/** The Sun in scene units for `kpcPerUnit`. */
export function sunScene(kpcPerUnit: number): [number, number, number] {
  return [MILKY_WAY.r0Kpc / kpcPerUnit, 0, MILKY_WAY.zSunKpc / kpcPerUnit];
}

/** Local Bubble: centre, in-plane and vertical semi-axes (scene units) and interior density floor. */
export function localCavity(kpcPerUnit: number, strength: number, bubble = 0): Float32Array {
  const s = sunScene(kpcPerUnit);
  if (bubble > 0) {
    const unit = bubble / (1000 * kpcPerUnit);
    return Float32Array.of(...s, unit * gas.bubbleRadius, unit * gas.bubbleNorth, 0,
      unit * gas.bubbleSouth, gas.bubbleShell / gas.bubbleRadius);
  }
  const c = localIsm.cavity;
  return Float32Array.of(s[0], s[1], s[2], c.radiusPc / 1000 / kpcPerUnit,
    c.heightPc / 1000 / kpcPerUnit, 1 - strength * (1 - c.floor), 0, 0);
}

/** A named cloud complex as a dust packet (scene units; quaternion xyzw). */
export interface LocalCloud {
  pos: [number, number, number];
  scale: [number, number, number];
  quat: [number, number, number, number];
  /** Peak tau_V through the thinnest axis (the line of sight). */
  tauV0: number;
}

/** Packets for the named complexes; `strength` scales their columns. None at 0. */
export function localClouds(kpcPerUnit: number, strength: number): LocalCloud[] {
  if (!(strength > 0)) return [];
  const sun = sunScene(kpcPerUnit);
  const fwhm = 1 / (2 * Math.sqrt(2 * Math.log(2)));
  return localIsm.clouds.map((c) => {
    const f = galacticDirection(c.l, c.b);
    // Sky basis at (l, b): north toward the Galactic pole, east toward +l.
    const east = [Math.sin(c.l * Math.PI / 180), Math.cos(c.l * Math.PI / 180), 0];
    const north = [east[1]! * f[2] - east[2]! * f[1], east[2]! * f[0] - east[0]! * f[2], east[0]! * f[1] - east[1]! * f[0]];
    const pa = c.paDeg * Math.PI / 180;
    const major = north.map((n, i) => Math.cos(pa) * n + Math.sin(pa) * east[i]!);
    const minor = north.map((n, i) => -Math.sin(pa) * n + Math.cos(pa) * east[i]!);
    const d = c.dPc / 1000 / kpcPerUnit;
    const width = (deg: number) => d * Math.tan(deg * Math.PI / 180) * fwhm;
    const sMin = width(c.minDeg);
    return {
      pos: [sun[0] + d * f[0], sun[1] + d * f[1], sun[2] + d * f[2]],
      scale: [width(c.majDeg), sMin, sMin],
      quat: quatFromAxes(major, minor, [...f]),
      tauV0: strength * c.av / 1.086,
    };
  });
}

/** Quaternion (xyzw) whose rotation takes the local x, y, z axes to a, b, c. */
function quatFromAxes(a: number[], b: number[], c: number[]): [number, number, number, number] {
  const [m00, m10, m20] = a as [number, number, number];
  const [m01, m11, m21] = b as [number, number, number];
  const [m02, m12, m22] = c as [number, number, number];
  const tr = m00 + m11 + m22;
  let q: [number, number, number, number];
  if (tr > 0) {
    const k = 2 * Math.sqrt(1 + tr);
    q = [(m21 - m12) / k, (m02 - m20) / k, (m10 - m01) / k, k / 4];
  } else if (m00 > m11 && m00 > m22) {
    const k = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [k / 4, (m01 + m10) / k, (m02 + m20) / k, (m21 - m12) / k];
  } else if (m11 > m22) {
    const k = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / k, k / 4, (m12 + m21) / k, (m02 - m20) / k];
  } else {
    const k = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / k, (m12 + m21) / k, k / 4, (m10 - m01) / k];
  }
  return q;
}

