import type { Vector3 } from '../../../core/physics/light/sunlight';

export interface SubsurfaceDipole {
  readonly positionM: Vector3;
  readonly momentTm3: Vector3;
  readonly label: string;
}

const SQRT3 = Math.sqrt(3);
const SQRT6 = Math.sqrt(6);
const SQRT10 = Math.sqrt(10);
const SQRT15 = Math.sqrt(15);

export function rotateZ(v: Vector3, angleRad: number): Vector3 {
  if (angleRad === 0) return v;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

// source: Langel 1987 Geomagnetism vol. 1 ch. 4 IGRF Schmidt quasi-normalized Cartesian solid harmonics (n = 1..3), exact grad(Phi) with zero pole singularity and div(B) = 0
export function evaluateGaussHarmonicsT(
  pointBodyM: Vector3,
  referenceRadiusM: number,
  gNt: readonly number[],
  hNt: readonly number[],
  maxDegree: 1 | 3,
): Vector3 {
  const x = pointBodyM[0];
  const y = pointBodyM[1];
  const z = pointBodyM[2];
  const r2 = x * x + y * y + z * z;
  if (r2 <= 0) return [0, 0, 0];
  const r = Math.sqrt(r2);
  const invR2 = 1 / r2;

  let bxNt = 0;
  let byNt = 0;
  let bzNt = 0;

  if (gNt.length >= 2) {
    const g10 = gNt[0] ?? 0;
    const g11 = gNt[1] ?? 0;
    const h11 = hNt[1] ?? 0;
    const scale1 = (referenceRadiusM / r) ** 3;
    const h1 = g10 * z + g11 * x + h11 * y;
    const radialFactor = 3 * h1 * invR2;
    bxNt += scale1 * (radialFactor * x - g11);
    byNt += scale1 * (radialFactor * y - h11);
    bzNt += scale1 * (radialFactor * z - g10);
  }

  if (maxDegree >= 3 && gNt.length >= 5) {
    const g20 = gNt[2] ?? 0;
    const g21 = gNt[3] ?? 0;
    const h21 = hNt[3] ?? 0;
    const g22 = gNt[4] ?? 0;
    const h22 = hNt[4] ?? 0;

    const p20 = 0.5 * (2 * z * z - x * x - y * y);
    const p21c = SQRT3 * x * z;
    const p21s = SQRT3 * y * z;
    const p22c = 0.5 * SQRT3 * (x * x - y * y);
    const p22s = SQRT3 * x * y;

    const h2 = g20 * p20 + g21 * p21c + h21 * p21s + g22 * p22c + h22 * p22s;
    const dh2x = -g20 * x + g21 * SQRT3 * z + g22 * SQRT3 * x + h22 * SQRT3 * y;
    const dh2y = -g20 * y + h21 * SQRT3 * z - g22 * SQRT3 * y + h22 * SQRT3 * x;
    const dh2z = 2 * g20 * z + g21 * SQRT3 * x + h21 * SQRT3 * y;

    const scale2 = ((referenceRadiusM ** 4) / (r2 * r2 * r));
    const radialFactor2 = 5 * h2 * invR2;
    bxNt += scale2 * (radialFactor2 * x - dh2x);
    byNt += scale2 * (radialFactor2 * y - dh2y);
    bzNt += scale2 * (radialFactor2 * z - dh2z);
  }

  if (maxDegree >= 3 && gNt.length >= 9) {
    const g30 = gNt[5] ?? 0;
    const g31 = gNt[6] ?? 0;
    const h31 = hNt[6] ?? 0;
    const g32 = gNt[7] ?? 0;
    const h32 = hNt[7] ?? 0;
    const g33 = gNt[8] ?? 0;
    const h33 = hNt[8] ?? 0;

    const x2 = x * x;
    const y2 = y * y;
    const z2 = z * z;

    const p30 = 0.5 * z * (2 * z2 - 3 * x2 - 3 * y2);
    const c31 = 0.25 * SQRT6;
    const p31c = c31 * x * (4 * z2 - x2 - y2);
    const p31s = c31 * y * (4 * z2 - x2 - y2);
    const c32 = 0.5 * SQRT15;
    const p32c = c32 * z * (x2 - y2);
    const p32s = SQRT15 * x * y * z;
    const c33 = 0.25 * SQRT10;
    const p33c = c33 * x * (x2 - 3 * y2);
    const p33s = c33 * y * (3 * x2 - y2);

    const h3 =
      g30 * p30
      + g31 * p31c + h31 * p31s
      + g32 * p32c + h32 * p32s
      + g33 * p33c + h33 * p33s;

    const dh3x =
      g30 * (-3 * x * z)
      + g31 * c31 * (4 * z2 - 3 * x2 - y2)
      + h31 * c31 * (-2 * x * y)
      + g32 * (SQRT15 * x * z)
      + h32 * (SQRT15 * y * z)
      + g33 * c33 * (3 * x2 - 3 * y2)
      + h33 * c33 * (6 * x * y);

    const dh3y =
      g30 * (-3 * y * z)
      + g31 * c31 * (-2 * x * y)
      + h31 * c31 * (4 * z2 - x2 - 3 * y2)
      + g32 * (-SQRT15 * y * z)
      + h32 * (SQRT15 * x * z)
      + g33 * c33 * (-6 * x * y)
      + h33 * c33 * (3 * x2 - 3 * y2);

    const dh3z =
      g30 * (3 * z2 - 1.5 * x2 - 1.5 * y2)
      + g31 * c31 * (8 * x * z)
      + h31 * c31 * (8 * y * z)
      + g32 * c32 * (x2 - y2)
      + h32 * (SQRT15 * x * y);

    const scale3 = (referenceRadiusM ** 5) / (r2 * r2 * r2 * r);
    const radialFactor3 = 7 * h3 * invR2;
    bxNt += scale3 * (radialFactor3 * x - dh3x);
    byNt += scale3 * (radialFactor3 * y - dh3y);
    bzNt += scale3 * (radialFactor3 * z - dh3z);
  }

  return [bxNt * 1e-9, byNt * 1e-9, bzNt * 1e-9];
}

// source: Jackson 1999 Classical Electrodynamics eq. 5.56 exact magnetic point dipole field B = (3*(m.d)*d / |d|^5 - m / |d|^3)
export function evaluatePointDipoleT(pointM: Vector3, dipole: SubsurfaceDipole): Vector3 {
  const dx = pointM[0] - dipole.positionM[0];
  const dy = pointM[1] - dipole.positionM[1];
  const dz = pointM[2] - dipole.positionM[2];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 <= 1e-18) return [0, 0, 0];
  const invD = 1 / Math.sqrt(d2);
  const invD3 = invD * invD * invD;
  const invD5 = invD3 * invD * invD;
  const md = dipole.momentTm3[0] * dx + dipole.momentTm3[1] * dy + dipole.momentTm3[2] * dz;
  const k = 3 * md * invD5;
  return [
    k * dx - dipole.momentTm3[0] * invD3,
    k * dy - dipole.momentTm3[1] * invD3,
    k * dz - dipole.momentTm3[2] * invD3,
  ];
}
