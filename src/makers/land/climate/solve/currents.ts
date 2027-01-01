import {
  EARTH_GRAVITY_MS2,
  EARTH_OMEGA_RADS,
  HALF_PI,
  clamp,
  eastOf,
  exp,
  mix,
  shareBelow,
  smooth,
} from '../../../../universe/systems/air/climate/math';
import { spreadWm2K } from '../../../../universe/systems/air/climate/heat-laws';
import { airDensityKgM3, spinRadS } from '../../../../universe/systems/air/climate/record';
import { MONTHS, type SolverState } from './state';

// source: Stommel 1948 wind-driven gyres + Welander 1959 thermocline scaling + coastal Ekman upwelling
export function solveCurrents(
  st: SolverState,
  adv: Float32Array,
  cool: Float32Array,
  deep: Float32Array,
  sl: Float32Array,
  hasSea: boolean,
): void {
  const g = st.grid, r = st.record, c = g.c;
  adv.fill(0); cool.fill(0); st.rise.fill(0); st.cur.fill(0);
  if (!hasSea || !r.hasWater || r.pressurePa < 1) return;

  const om = r.sky.spinWay * spinRadS(r), rad = r.radiusM, rho = airDensityKgM3(r);
  const tau = new Float32Array(3 * c);
  for (let m = 0; m < MONTHS; m++) {
    const u3 = st.wind3[m]!, gu = st.gust[m]!;
    for (let i = 0; i < c; i++) {
      const vx = u3[3 * i]!, vy = u3[3 * i + 1]!, vz = u3[3 * i + 2]!;
      const gs = 3 + 4.5 * gu[i]!;
      const s = Math.sqrt(vx * vx + vy * vy + vz * vz + gs * gs);
      const k = rho * 1.4e-3 * s / MONTHS;
      tau[3 * i] = tau[3 * i]! + vx * k;
      tau[3 * i + 1] = tau[3 * i + 1]! + vy * k;
      tau[3 * i + 2] = tau[3 * i + 2]! + vz * k;
    }
  }

  const beta0 = 2 * om / rad;
  const fr = Math.max(Math.abs(beta0) * 3 * rad * HALF_PI / g.n, 1e-8);
  const HT = 400;
  const dif = new Float32Array(4 * c), ad = new Float32Array(4 * c), own = new Float32Array(c), b = new Float32Array(c);

  for (let i = 0; i < c; i++) {
    if (st.sea[i]! <= 0.5) { own[i] = 1; continue; }
    const dx = g.dir[3 * i]!, dy = g.dir[3 * i + 1]!, dz = g.dir[3 * i + 2]!;
    const eVec = eastOf([dx, dy, dz]);
    const bt = beta0 * Math.sqrt(Math.max(0, 1 - dz * dz));
    let curl = 0, landTerm = 0;
    const o4 = 4 * i;
    for (let q = 0; q < 4; q++) {
      const j = g.nb[o4 + q]!;
      const seaJ = st.sea[j]! > 0.5;
      const l = g.el[o4 + q]! * rad;
      const no = 12 * i + 3 * q;
      const nx = g.nrm[no]!, ny = g.nrm[no + 1]!, nz = g.nrm[no + 2]!;
      const tx = 0.5 * (tau[3 * i]! + (seaJ ? tau[3 * j]! : tau[3 * i]!));
      const ty = 0.5 * (tau[3 * i + 1]! + (seaJ ? tau[3 * j + 1]! : tau[3 * i + 1]!));
      const tz = 0.5 * (tau[3 * i + 2]! + (seaJ ? tau[3 * j + 2]! : tau[3 * i + 2]!));
      const cx = dy * nz - dz * ny, cy = dz * nx - dx * nz, cz = dx * ny - dy * nx;
      curl += (tx * cx + ty * cy + tz * cz) * l;
      const k = fr * g.geo[o4 + q]!;
      const fl = Math.max(0, bt * (eVec[0] * nx + eVec[1] * ny + eVec[2] * nz) * l);
      if (seaJ) { dif[o4 + q] = k; ad[o4 + q] = fl; landTerm += fl; }
      else landTerm += k + fl;
    }
    own[i] = Math.max(landTerm, 1e-8);
    b[i] = -curl / (1027 * HT);
  }

  const psi = new Float32Array(c);
  st.tower.solve(dif, ad, own, b, psi, 8);

  const thin = clamp(Math.sqrt(Math.abs(om) / EARTH_OMEGA_RADS), 0.05, 1.4);
  const ek = new Float32Array(3 * c), vol = new Float32Array(3 * c);
  const gp = new Float32Array(3);
  for (let i = 0; i < c; i++) {
    if (st.sea[i]! <= 0.5) continue;
    const dx = g.dir[3 * i]!, dy = g.dir[3 * i + 1]!, dz = g.dir[3 * i + 2]!;
    g.gradAt(psi, i, gp, 0);
    const gpx = gp[0]! / rad, gpy = gp[1]! / rad, gpz = gp[2]! / rad;
    const vx = dy * gpz - dz * gpy, vy = dz * gpx - dx * gpz, vz = dx * gpy - dy * gpx;
    const f = 2 * om * dz, k = 6e-6;
    const tx = tau[3 * i]!, ty = tau[3 * i + 1]!, tz = tau[3 * i + 2]!;
    const cx = dy * tz - dz * ty, cy = dz * tx - dx * tz, cz = dx * ty - dy * tx;
    const dn = 1 / (1027 * (k * k + f * f));
    let ekx = (tx * k - cx * f) * dn, eky = (ty * k - cy * f) * dn, ekz = (tz * k - cz * f) * dn;
    const ekLen = Math.sqrt(ekx * ekx + eky * eky + ekz * ekz);
    if (ekLen > 3) { const s = 3 / ekLen; ekx *= s; eky *= s; ekz *= s; }
    ek[3 * i] = ekx; ek[3 * i + 1] = eky; ek[3 * i + 2] = ekz;

    let volx = ekx + vx * 0.7 * HT * thin;
    let voly = eky + vy * 0.7 * HT * thin;
    let volz = ekz + vz * 0.7 * HT * thin;
    const volLen = Math.sqrt(volx * volx + voly * voly + volz * volz);
    if (volLen > 120 * thin) { const s = 120 * thin / volLen; volx *= s; voly *= s; volz *= s; }
    vol[3 * i] = volx; vol[3 * i + 1] = voly; vol[3 * i + 2] = volz;

    let ux = vx + ekx / 60, uy = vy + eky / 60, uz = vz + ekz / 60;
    const uLen = Math.sqrt(ux * ux + uy * uy + uz * uz);
    if (uLen > 1.6) { const s = 1.6 / uLen; ux *= s; uy *= s; uz *= s; }
    st.cur[3 * i] = ux; st.cur[3 * i + 1] = uy; st.cur[3 * i + 2] = uz;
  }

  const cpWater = 4.1e6;
  const invRad2 = 1 / (rad * rad);
  for (let i = 0; i < c; i++) {
    if (st.sea[i]! <= 0.5) continue;
    const frozen = shareBelow(sl[i]! - 270.6, 2.2);
    let div = 0;
    const o4 = 4 * i;
    for (let q = 0; q < 4; q++) {
      const j = g.nb[o4 + q]!;
      if (st.sea[j]! > 0.5) {
        const l = g.el[o4 + q]! * rad;
        const no = 12 * i + 3 * q;
        const nx = g.nrm[no]!, ny = g.nrm[no + 1]!, nz = g.nrm[no + 2]!;
        const uDot = 0.5 * (
          (vol[3 * i]! + vol[3 * j]!) * nx +
          (vol[3 * i + 1]! + vol[3 * j + 1]!) * ny +
          (vol[3 * i + 2]! + vol[3 * j + 2]!) * nz
        );
        adv[o4 + q] = cpWater * Math.max(0, -uDot * l) * invRad2;
        div += 0.5 * (
          (ek[3 * i]! + ek[3 * j]!) * nx +
          (ek[3 * i + 1]! + ek[3 * j + 1]!) * ny +
          (ek[3 * i + 2]! + ek[3 * j + 2]!) * nz
        ) * l;
      }
    }
    const w = Math.max(0, div / (g.area[i]! * rad * rad));
    st.rise[i] = w;
    cool[i] = Math.min(cpWater * w * 0.3, 12) * (1 - frozen);
    deep[i] = Math.max(271.3, Math.min(sl[i]!, mix(274.5, sl[i]! - 7, smooth(279, 294, sl[i]!))));
  }
}

export function spreadHeat(st: SolverState, sl: Float32Array, carry: Float32Array, dif: Float32Array): void {
  const g = st.grid, r = st.record, c = g.c;
  for (let i = 0; i < c; i++) {
    const dz = g.dir[3 * i + 2]!;
    carry[i] = spreadWm2K(r, dz, sl[i]!);
  }
  for (let i = 0; i < c; i++) {
    const o4 = 4 * i;
    for (let q = 0; q < 4; q++) {
      const j = g.nb[o4 + q]!;
      const bothSea = r.hasWater && st.sea[i]! > 0.5 && st.sea[j]! > 0.5 ? 0.10 : 0;
      const high = exp(-0.5 * (st.h[i]! + st.h[j]!) / 2200 * (r.gravityMS2 / EARTH_GRAVITY_MS2));
      dif[o4 + q] = (0.5 * (carry[i]! + carry[j]!) * high + bothSea) * g.geo[o4 + q]!;
    }
  }
}
