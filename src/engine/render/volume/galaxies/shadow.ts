import type { GasMaps } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { GAS_TABLE, GasParams } from '../../../../makers/cosmos/galaxy/physics/dust/gas/rows';
import type { LightGroup } from './mixture';
import { GALAXY_LIGHT_GROUPS, GALAXY_SHADOW } from './layout';

const SECH2_RATE = 1.813799364;
const SECH2_HALF_RATE = 0.906899682;

function sech2Value(dz: number, height: number): number {
  const rate = SECH2_RATE / Math.max(height, 1e-6);
  const ex = Math.exp(-Math.min(Math.abs(dz) * rate, 60));
  return (rate * ex) / ((1 + ex) * (1 + ex));
}

function sech2CdfDiff(da: number, db: number, height: number): number {
  const h = Math.max(height, 1e-6);
  const a = Math.max(-20, Math.min(20, (SECH2_HALF_RATE * da) / h));
  const b = Math.max(-20, Math.min(20, (SECH2_HALF_RATE * db) / h));
  return 0.5 * (Math.tanh(b) - Math.tanh(a));
}

// source: good-march vt-sample.wgsl vt_shadow_column sech^2 disc path normaliser.
function shadowColumnScale(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  coldHeight: number,
): number {
  const dist = Math.hypot(cx - px, cy - py, cz - pz);
  if (!(dist > 0)) return 0;
  const dz = cz - pz;
  const h = Math.max(coldHeight, 1e-5);
  const mean = Math.abs(dz) < 0.01 * h ? sech2Value(0.5 * (pz + cz), h) : sech2CdfDiff(pz, cz, h) / dz;
  return Math.max(0.001, dist * mean);
}

function coldHeightAt(gasMaps: GasMaps, radius: number): number {
  const params = gasMaps.params;
  const rMin = params[GasParams.float('geom', 'rMin')]!;
  const lnSpan = params[GasParams.float('geom', 'lnSpan')]!;
  const u = Math.log(Math.max(radius, 1e-9) / Math.max(rMin, 1e-9)) / Math.max(lnSpan, 1e-6);
  const x = Math.max(0, Math.min(GAS_TABLE - 1, u * GAS_TABLE - 0.5));
  const i = Math.min(GAS_TABLE - 2, Math.floor(x));
  const f = x - i;
  const base = GasParams.float('profile');
  const h0 = params[base + 8 * i + 1]!;
  const h1 = params[base + 8 * (i + 1) + 1]!;
  return Math.max(1e-5, h0 + f * (h1 - h0));
}

function expCdfDiff(da: number, db: number, height: number): number {
  const h = Math.max(height, 1e-6);
  if (da * db > 0) {
    return 0.5 * Math.sign(da) * (Math.exp(-Math.min(Math.abs(da) / h, 60)) - Math.exp(-Math.min(Math.abs(db) / h, 60)));
  }
  const ca = 0.5 * Math.sign(da) * (1 - Math.exp(-Math.min(Math.abs(da) / h, 60)));
  const cb = 0.5 * Math.sign(db) * (1 - Math.exp(-Math.min(Math.abs(db) / h, 60)));
  return cb - ca;
}

function smoothDustSegCol(
  gasMaps: GasMaps,
  xa: number,
  ya: number,
  za: number,
  xb: number,
  yb: number,
  zb: number,
  segLen: number,
): number {
  const params = gasMaps.params;
  const rMin = params[GasParams.float('geom', 'rMin')]!;
  const lnSpan = params[GasParams.float('geom', 'lnSpan')]!;
  const nR = params[GasParams.float('geom', 'nR')]!;
  const nPhi = params[GasParams.float('geom', 'nPhi')]!;
  const liftedH = params[GasParams.float('misc', 'lifted')]!;
  const xm = 0.5 * (xa + xb);
  const ym = 0.5 * (ya + yb);
  const r = Math.hypot(xm, ym);
  const u = Math.log(Math.max(r, 1e-9) / Math.max(rMin, 1e-9)) / Math.max(lnSpan, 1e-6);
  const edge = Math.min(1, Math.max(0, (1 - u) * nR));
  if (!(edge > 0)) return 0;

  const rx = Math.max(0, Math.min(GAS_TABLE - 1, u * GAS_TABLE - 0.5));
  const ri = Math.min(GAS_TABLE - 2, Math.floor(rx));
  const rf = rx - ri;
  const base = GasParams.float('profile');
  const h0 = Math.max(1e-6, params[base + 8 * ri]! + rf * (params[base + 8 * (ri + 1)]! - params[base + 8 * ri]!));
  const h1 = Math.max(1e-6, params[base + 8 * ri + 1]! + rf * (params[base + 8 * (ri + 1) + 1]! - params[base + 8 * ri + 1]!));
  const h2 = Math.max(1e-6, params[base + 8 * ri + 2]! + rf * (params[base + 8 * (ri + 1) + 2]! - params[base + 8 * ri + 2]!));
  const phase = params[base + 8 * ri + 3]! + rf * (params[base + 8 * (ri + 1) + 3]! - params[base + 8 * ri + 3]!);

  const turns = (Math.atan2(ym, xm) - phase) / (2 * Math.PI);
  const v = turns - Math.floor(turns);
  const mx = Math.max(0, Math.min(nR - 1, u * nR - 0.5));
  const my = v * nPhi - 0.5;
  const mi = Math.min(nR - 2, Math.floor(mx));
  const mj = Math.floor(my);
  const fx = mx - mi;
  const fy = my - mj;
  const j0 = ((mj % nPhi) + nPhi) % nPhi;
  const j1 = (j0 + 1) % nPhi;
  const i00 = 4 * (mi * nPhi + j0);
  const i01 = 4 * (mi * nPhi + j1);
  const i10 = 4 * ((mi + 1) * nPhi + j0);
  const i11 = 4 * ((mi + 1) * nPhi + j1);
  const w00 = (1 - fx) * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w10 = fx * (1 - fy);
  const w11 = fx * fy;

  const aux = gasMaps.aux;
  const z0 = aux[i00]! * w00 + aux[i01]! * w01 + aux[i10]! * w10 + aux[i11]! * w11;
  const da = za - z0;
  const db = zb - z0;
  const minAbsD = da * db > 0 ? Math.min(Math.abs(da), Math.abs(db)) : 0;
  if (minAbsD > 9 * h2 + 4 * liftedH) return 0;

  const map = gasMaps.map;
  const m0 = map[i00]! * w00 + map[i01]! * w01 + map[i10]! * w10 + map[i11]! * w11;
  const m1 = map[i00 + 1]! * w00 + map[i01 + 1]! * w01 + map[i10 + 1]! * w10 + map[i11 + 1]! * w11;
  const m2 = map[i00 + 2]! * w00 + map[i01 + 2]! * w01 + map[i10 + 2]! * w10 + map[i11 + 2]! * w11;
  const m3 = map[i00 + 3]! * w00 + map[i01 + 3]! * w01 + map[i10 + 3]! * w10 + map[i11 + 3]! * w11;
  const clumped = aux[i00 + 3]! * w00 + aux[i01 + 3]! * w01 + aux[i10 + 3]! * w10 + aux[i11 + 3]! * w11;

  const dd = db - da;
  let f0: number, f1: number, f2: number, f3: number;
  if (Math.abs(dd) > 0.05 * Math.min(h0, h1, h2, liftedH)) {
    f0 = (sech2CdfDiff(da, db, h0) * segLen) / dd;
    f1 = (sech2CdfDiff(da, db, h1) * segLen) / dd;
    f2 = (sech2CdfDiff(da, db, h2) * segLen) / dd;
    f3 = (expCdfDiff(da, db, liftedH) * segLen) / dd;
  } else {
    const dm = 0.5 * (da + db);
    f0 = sech2Value(dm, h0) * segLen;
    f1 = sech2Value(dm, h1) * segLen;
    f2 = sech2Value(dm, h2) * segLen;
    f3 = (Math.exp(-Math.min(Math.abs(dm) / Math.max(liftedH, 1e-6), 60)) / (2 * Math.max(liftedH, 1e-6))) * segLen;
  }
  return ((m0 + clumped) * f0 + m1 * f1 + m2 * f2 + m3 * f3) * edge;
}

export function buildShadowResidualGrid(
  gasMaps: GasMaps | null,
  groups: readonly LightGroup[],
  halfXy: number,
  halfZ: number,
  dustScale: number,
): Float32Array {
  const nx = GALAXY_SHADOW.nx;
  const ny = GALAXY_SHADOW.ny;
  const nz = GALAXY_SHADOW.nz;
  const out = new Float32Array(nx * ny * nz * 8);
  if (!gasMaps || !(dustScale > 0) || !groups.length) return out;

  const steps = 24;
  for (let iz = 0; iz < nz; iz++) {
    const fz = ((iz + 0.5) / nz) * 2 - 1;
    const z = Math.sign(fz) * Math.pow(Math.abs(fz), 2.5) * halfZ;
    for (let iy = 0; iy < ny; iy++) {
      const y = (((iy + 0.5) / ny) * 2 - 1) * halfXy;
      for (let ix = 0; ix < nx; ix++) {
        const x = (((ix + 0.5) / nx) * 2 - 1) * halfXy;
        const r = Math.hypot(x, y);
        const coldH = coldHeightAt(gasMaps, r);
        const cellOffset = ((iz * ny + iy) * nx + ix) * 8;
        for (let g = 0; g < Math.min(groups.length, GALAXY_LIGHT_GROUPS); g++) {
          const [cx, cy, cz] = groups[g]!.centre;
          const dx = cx - x;
          const dy = cy - y;
          const dz = cz - z;
          const dist = Math.hypot(dx, dy, dz);
          if (!(dist > 1e-6)) continue;
          const segLen = dist / steps;
          let tau = 0;
          for (let s = 0; s < steps; s++) {
            const f0 = s / steps;
            const f1 = (s + 1) / steps;
            tau += smoothDustSegCol(gasMaps, x + dx * f0, y + dy * f0, z + dz * f0, x + dx * f1, y + dy * f1, z + dz * f1, segLen) * dustScale;
          }
          const scale = shadowColumnScale(x, y, z, cx, cy, cz, coldH);
          out[cellOffset + g] = scale > 0 ? tau / scale : 0;
        }
      }
    }
  }
  return out;
}
