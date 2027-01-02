import { across, cross, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';

export interface SphericalOpticalTable {
  readonly nPhi: number;
  readonly nTheta: number;
  readonly nR: number;
  readonly rMin: number;
  readonly rMax: number;
  readonly axisX: Vec3;
  readonly axisY: Vec3;
  readonly axisZ: Vec3;
  readonly tauV: Float32Array;
}

// source: jets-nuclei/nucleus.py & yso.py table, radial optical depth on a spherical (phi, cos theta, log r) grid.
export function buildSphericalOpticalTable(
  rMin: number,
  rMax: number,
  axis: Vec3,
  tauPerUnit: (x: number, y: number, z: number) => number,
  grid: readonly [nPhi: number, nTheta: number, nR: number] = [32, 24, 28],
): SphericalOpticalTable {
  const [nPhi, nTheta, nR] = grid;
  const axisZ = unit(axis);
  const axisX = across(axisZ);
  const axisY = cross(axisZ, axisX);
  const logStep = Math.log(rMax / rMin) / nR;
  const tauV = new Float32Array(nPhi * nTheta * nR);
  for (let i = 0; i < nPhi; i++) {
    const phi = ((i + 0.5) / nPhi) * 2 * Math.PI;
    const cp = Math.cos(phi), sp = Math.sin(phi);
    for (let j = 0; j < nTheta; j++) {
      const mu = ((j + 0.5) / nTheta) * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - mu * mu));
      const dx = sinT * cp * axisX[0] + sinT * sp * axisY[0] + mu * axisZ[0];
      const dy = sinT * cp * axisX[1] + sinT * sp * axisY[1] + mu * axisZ[1];
      const dz = sinT * cp * axisX[2] + sinT * sp * axisY[2] + mu * axisZ[2];
      let accum = 0;
      for (let k = 0; k < nR; k++) {
        const ra = rMin * Math.exp(logStep * k);
        const rb = rMin * Math.exp(logStep * (k + 1));
        const rMid = rMin * Math.exp(logStep * (k + 0.5));
        const dTau = tauPerUnit(rMid * dx, rMid * dy, rMid * dz) * (rb - ra);
        tauV[(i * nTheta + j) * nR + k] = accum + 0.5 * dTau;
        accum += dTau;
      }
    }
  }
  return { nPhi, nTheta, nR, rMin, rMax, axisX, axisY, axisZ, tauV };
}

export function lookupSphericalOpticalTable(table: SphericalOpticalTable, x: number, y: number, z: number): number {
  const r = Math.hypot(x, y, z);
  const lx = x * table.axisX[0] + y * table.axisX[1] + z * table.axisX[2];
  const ly = x * table.axisY[0] + y * table.axisY[1] + z * table.axisY[2];
  const lz = x * table.axisZ[0] + y * table.axisZ[1] + z * table.axisZ[2];
  const kFloat = (Math.log(Math.max(r, table.rMin * 1.0001) / table.rMin) / Math.log(table.rMax / table.rMin)) * table.nR - 0.5;
  const jFloat = ((lz / Math.max(r, 1e-9) + 1) * 0.5) * table.nTheta - 0.5;
  const phiNorm = ((Math.atan2(ly, lx) / (2 * Math.PI)) % 1 + 1) % 1;
  const iFloat = phiNorm * table.nPhi - 0.5;
  const kc = Math.min(Math.max(kFloat, 0), table.nR - 1.001);
  const jc = Math.min(Math.max(jFloat, 0), table.nTheta - 1.001);
  const i0 = Math.floor(iFloat);
  const fi = iFloat - i0;
  const j0 = Math.floor(jc), fj = jc - j0;
  const k0 = Math.floor(kc), fk = kc - k0;
  let sum = 0;
  for (let di = 0; di < 2; di++) {
    const wi = di ? fi : 1 - fi;
    const ii = ((i0 + di) % table.nPhi + table.nPhi) % table.nPhi;
    for (let dj = 0; dj < 2; dj++) {
      const wj = dj ? fj : 1 - fj;
      const jj = j0 + dj;
      for (let dk = 0; dk < 2; dk++) {
        const wk = dk ? fk : 1 - fk;
        sum += wi * wj * wk * table.tauV[(ii * table.nTheta + jj) * table.nR + (k0 + dk)]!;
      }
    }
  }
  return sum;
}
