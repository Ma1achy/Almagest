import { type MergerGalFrame } from '../records';

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(Math.max(x, lo), hi);
}

export function accelFromGalaxy3D(
  g: MergerGalFrame,
  dx: number,
  dy: number,
  dz: number,
  haloShare: number,
  out: [number, number, number],
): void {
  const r2 = dx * dx + dy * dy + dz * dz;
  const mBulge = g.mass * g.bulgeFrac;
  const qb = r2 + g.aBulge * g.aBulge;
  const invQb = mBulge / (qb * Math.sqrt(qb));
  let ax = -dx * invQb;
  let ay = -dy * invQb;
  let az = -dz * invQb;

  // 2. Flattened 3D Miyamoto-Nagai (1975) disc component (exact vertical restoring force `-dPhi/dz'`)
  const mDisc = g.mass * (1.0 - g.bulgeFrac);
  if (mDisc > 1e-5) {
    const zPrime = dx * g.n[0] + dy * g.n[1] + dz * g.n[2];
    const rx = dx - zPrime * g.n[0];
    const ry = dy - zPrime * g.n[1];
    const rz = dz - zPrime * g.n[2];
    const R2 = rx * rx + ry * ry + rz * rz;
    const zeta = Math.sqrt(zPrime * zPrime + g.bDisc * g.bDisc);
    const bigA = g.aDisc + zeta;
    const denom = R2 + bigA * bigA;
    const invD = mDisc / (denom * Math.sqrt(denom));
    const zFac = (bigA / Math.max(zeta, 1e-5)) * zPrime;
    ax -= invD * (rx + zFac * g.n[0]);
    ay -= invD * (ry + zFac * g.n[1]);
    az -= invD * (rz + zFac * g.n[2]);
  }

  // 3. Finite-mass Hernquist (1990) dark-matter halo: `Phi_h = -M_h / (r + a_h)` -> `F ~ -M_h / r^2` at large r
  const mHaloEff = g.mHalo * haloShare;
  if (mHaloEff > 1e-5) {
    const rEff = Math.sqrt(r2 + g.soft * g.soft * 0.25);
    const rPlusA = rEff + g.aHalo;
    const invH = mHaloEff / (rEff * rPlusA * rPlusA);
    ax -= dx * invH;
    ay -= dy * invH;
    az -= dz * invH;
  }

  out[0] = ax;
  out[1] = ay;
  out[2] = az;
}

export function circularSpeed3D(g: MergerGalFrame, r: number, haloShare = 1.0): number {
  const rSafe = Math.max(r, 0.015);
  const dx = rSafe * g.e1[0];
  const dy = rSafe * g.e1[1];
  const dz = rSafe * g.e1[2];
  const acc: [number, number, number] = [0, 0, 0];
  accelFromGalaxy3D(g, dx, dy, dz, haloShare, acc);
  const aRad = -(acc[0] * g.e1[0] + acc[1] * g.e1[1] + acc[2] * g.e1[2]);
  return Math.sqrt(Math.max(rSafe * aRad, 1e-6));
}

/** Local Hernquist dark-halo + baryon density `rho(r)` for Chandrasekhar (1943) dynamical friction. */
export function localHaloBaryonDensity(g: MergerGalFrame, r: number, haloShare: number): number {
  const rs = Math.sqrt(r * r + g.soft * g.soft);
  const ah = g.aHalo;
  const ab = Math.max(g.aDisc, g.aBulge);
  const rhoHalo = ((g.mHalo * haloShare) * ah) / (2.0 * Math.PI * rs * Math.pow(rs + ah, 3));
  const rhoBar = (g.mass * ab) / (2.0 * Math.PI * rs * Math.pow(rs + ab, 3));
  return rhoHalo + rhoBar;
}

export function erfApprox(x: number): number {
  const s = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1.0 / (1.0 + 0.3275911 * ax);
  const y =
    1.0 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-ax * ax);
  return s * y;
}
