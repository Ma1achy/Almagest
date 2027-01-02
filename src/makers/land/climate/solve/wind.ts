import { whole } from '../../../../core/math/det';
import { hadleyEdgeRad } from '../../../../core/physics/matter/circulation';
import {
  EARTH_PRESSURE_PA,
  HALF_PI,
  PI,
  TAU,
  clamp,
  cos,
  exp,
  log,
  mix,
  smooth,
} from '../../../../universe/systems/air/climate/math';
import { beltMeans } from '../belts';
import { airDensityKgM3, spinRadS } from '../../../../universe/systems/air/climate/record';
import type { SolverState } from './state';

const EARTH_TURN_S = 7.292e-5, EARTH_RADIUS_M = 6.371e6, EARTH_EDGE_RAD = hadleyEdgeRad(EARTH_TURN_S), EARTH_AIR_KG_M3 = 1.2, EARTH_WARMTH_K = 288;
// source: ESTIMATE, the push for a contrast of 45 K that gives this solver the wind of the Earth's seas, 6.64 m/s at 10 m in the measurements told by Archer and Jacobson 2005
const EARTH_BELT_PA = 850, EARTH_CONTRAST_K = 45;
// source: ESTIMATE, the time clouds need to carry off what runs together, and the depth of the layer whose warmth drives the wind, in parts of what the ground holds back: 3 km on the Earth
const CLOUDS_TAKE_S = 1800, LAYERS_HELD = 6, BACK_ROUNDS = 2;
const KARMAN = 0.4;
// source: logarithmic wind over even ground, the stress in shares of density and speed squared at 10 m; the roughness of open sea and of open flat ground from the table under Roughness length, Wikipedia
const stressAt10m = (roughM: number) => whole(KARMAN / log(10 / roughM), 2);
const SEA_STRESS = stressAt10m(0.0002), LAND_STRESS = stressAt10m(0.03);

const LATITUDE_BELTS = 90, LONGITUDE_BELTS = 36;

export function windColumns(st: SolverState, heightM: Float32Array) {
  const g = st.grid, c = g.c;
  const relief = new Float32Array(3 * c);
  if (st.record.pressurePa >= 1) {
    for (let i = 0; i < c; i++) g.gradAt(heightM, i, relief, 3 * i);
  }
  return {
    relief,
    wide: new Float32Array(c),
    belt: new Float32Array(LATITUDE_BELTS), beltWeight: new Float32Array(LATITUDE_BELTS), beltCopy: new Float32Array(LATITUDE_BELTS),
    warm: new Float32Array(LONGITUDE_BELTS), warmLat: new Float32Array(LONGITUDE_BELTS),
    warmCopy: new Float32Array(LONGITUDE_BELTS), warmLatCopy: new Float32Array(LONGITUDE_BELTS),
    itcz: new Float32Array(LONGITUDE_BELTS),
    gradP: new Float32Array(3), gradT: new Float32Array(3),
    gives: new Float32Array(c), pushed: new Float32Array(c), still: new Float32Array(4 * c),
  };
}

export function blowMonth(st: SolverState, m: number, sl: Float32Array, columns: ReturnType<typeof windColumns>): void {
  const g = st.grid, r = st.record, c = g.c;
  const u3 = st.wind3[m]!, uE = st.windE[m]!, uN = st.windN[m]!;
  const gu = st.gust[m]!, us = st.upslope[m]!, hvOut = st.heave[m]!;

  if (r.pressurePa < 1) {
    u3.fill(0); uE.fill(0); uN.fill(0); gu.fill(0); us.fill(0); hvOut.fill(0);
    return;
  }

  const om = r.sky.spinWay * spinRadS(r);
  const B = LATITUDE_BELTS;
  const wideRounds = Math.max(1, Math.round(9 * (g.n / 32) * (g.n / 32)));
  const wide = g.wide(sl, wideRounds, columns.wide);

  const z = beltMeans(g, wide, B, undefined, columns.belt, columns.beltWeight);
  const zTmp = columns.beltCopy;
  for (let s = 0; s < 3; s++) {
    zTmp.set(z);
    for (let k = 0; k < B; k++) {
      z[k] = 0.5 * zTmp[k]! + 0.25 * (zTmp[k > 0 ? k - 1 : 0]! + zTmp[k + 1 < B ? k + 1 : B - 1]!);
    }
  }
  const zone = (sz: number) => {
    const x = clamp((sz + 1) * 0.5 * B - 0.5, 0, B - 1.001);
    const i = Math.floor(x);
    return z[i]! + (z[i + 1]! - z[i]!) * (x - i);
  };

  let warmthK = 0;
  for (let k = 0; k < B; k++) warmthK += z[k]! / B;
  const rho = Math.max(airDensityKgM3(r, warmthK), 1e-6);
  // source: OURS, the air that the ground holds back is a sixteenth of the scale height deep, 500 m on the Earth
  const heldM = r.gasConstantJKgK * warmthK / r.gravityMS2 / 16;

  let peak = -1e9;
  for (let k = 0; k < B; k++) if (z[k]! > peak) peak = z[k]!;

  const Q = LONGITUDE_BELTS;
  const mt0 = columns.warm.fill(0), mt1 = columns.warmLat.fill(0);
  const lon = g.lon;
  const invTau = 1 / TAU;
  for (let i = 0; i < c; i++) {
    const q = Math.min(Q - 1, Math.max(0, Math.floor((lon[i]! * invTau + 0.5) * Q)));
    const e = exp(clamp((wide[i]! - peak) * 0.9, -40, 20)) * g.area[i]!;
    mt0[q] = mt0[q]! + e;
    mt1[q] = mt1[q]! + e * g.lat[i]!;
  }
  const o0 = columns.warmCopy, o1 = columns.warmLatCopy;
  for (let s = 0; s < 8; s++) {
    o0.set(mt0); o1.set(mt1);
    for (let q = 0; q < Q; q++) {
      const qp = (q + 1) % Q, qm = (q + Q - 1) % Q;
      mt0[q] = 0.5 * o0[q]! + 0.25 * (o0[qp]! + o0[qm]!);
      mt1[q] = 0.5 * o1[q]! + 0.25 * (o1[qp]! + o1[qm]!);
    }
  }
  const itczQ = columns.itcz;
  for (let q = 0; q < Q; q++) itczQ[q] = 0.5 * mt1[q]! / Math.max(mt0[q]!, 1e-20);

  const half = hadleyEdgeRad(om);
  const swing = r.sky.locked;
  const warmContrast = peak - 0.5 * (z[0]! + z[B - 1]!);
  // source: Held and Hou 1980 as told by Vallis, Woods Hole lecture 10, air that keeps its turning moves by omega a phi squared at the edge of the cell; OURS, the pressure that holds it goes as its density and the square of that
  const turning = Math.abs(om) * r.radiusM * half * half / (EARTH_TURN_S * EARTH_RADIUS_M * EARTH_EDGE_RAD * EARTH_EDGE_RAD);
  const strong = EARTH_BELT_PA * warmContrast / EARTH_CONTRAST_K * rho / EARTH_AIR_KG_M3 * turning * turning;

  const belts = (lat: number, itczVal: number) => {
    if (swing) return 0;
    const x = (lat - itczVal) / half;
    const a = Math.abs(x);
    const damp = a < 1 ? 1 : exp(-0.35 * (a - 1));
    const edge = 1 - smooth(0.92, 1.0, Math.abs(lat) / HALF_PI);
    return -strong * cos(PI * Math.min(a, 12)) * damp * edge;
  };

  // source: Lindzen & Nigam 1987 thermal pressure anomaly over ~3 km boundary layer (photoreal/tools/objects/planet-climate); that layer is a share of the scale height, so gravity falls out and the warmth stays
  const kt = 130 * (r.pressurePa / EARTH_PRESSURE_PA) * EARTH_WARMTH_K / warmthK;
  const wob = 10 * PI / 180 * Math.min(half / 0.5236, 1.6);
  const p = st.sP;
  for (let i = 0; i < c; i++) {
    const dz = g.dir[3 * i + 2]!;
    const tAnom = wide[i]! - (swing ? 0 : zone(dz));
    const lat = g.lat[i]!;
    const sx = (lon[i]! * invTau + 0.5) * Q - 0.5;
    const si = Math.floor(sx), sp = sx - si;
    const qi = ((si % Q) + Q) % Q;
    const itczVal = itczQ[qi]! + (itczQ[(qi + 1) % Q]! - itczQ[qi]!) * sp;
    p[i] = 0.4 * belts(lat, itczVal) + 0.3 * (belts(lat - wob, itczVal) + belts(lat + wob, itczVal)) - kt * tAnom;
  }

  const r1 = 1 / r.radiusM;
  const kk = swing ? 0.35 : 1.0;
  const scale = -kk * r1 / rho;
  const pushAt = (i: number, out: Float32Array) => {
    g.gradAt(p, i, out, 0);
    out[0] = out[0]! * scale; out[1] = out[1]! * scale; out[2] = out[2]! * scale;
  };
  // source: OURS, the speed at which the stress of the ground, the turning and the push of the pressure stand in balance
  const frictionAt = (i: number, ex: number, ey: number, ez: number, f: number) => {
    const holds = mix(LAND_STRESS, SEA_STRESS, st.sea[i]!) / heldM, push = ex * ex + ey * ey + ez * ez, f2 = f * f;
    return holds * Math.sqrt(2 * push / (f2 + Math.sqrt(f2 * f2 + 4 * holds * holds * push) + 1e-30));
  };
  const { gradP, gradT, relief, gives, pushed, still } = columns;
  const hv = st.sHv;
  const beta = 2 * Math.abs(om) * r1;
  const eastVec = g.eastVec, northVec = g.northVec;

  // source: the back pressure of Lindzen and Nigam 1987, told by Back and Bretherton 2009 as what keeps the inflow from gathering in one place: air that runs together lifts the layer near the ground and weighs against the push; ESTIMATE, for half an hour before the clouds carry it off. Solved as the pressure at which both stand, for a finer grid would else gather all in one cell
  const { sDif: spreads, sOwn: own, sB: b, sKs: across, sX: held } = st;
  const reachM2 = r.gravityMS2 * CLOUDS_TAKE_S * kk * LAYERS_HELD * heldM;
  pushed.set(p);
  // source: OURS, without water the air near the ground is mixed to the same lapse as the air over it, so that lifting it costs no weight and nothing holds the inflow back
  for (let round = 0; r.hasWater && round < BACK_ROUNDS; round++) {
    for (let i = 0; i < c; i++) {
      const f = 2 * om * g.dir[3 * i + 2]!;
      pushAt(i, gradP);
      const fric = frictionAt(i, gradP[0]!, gradP[1]!, gradP[2]!, f) + 1e-7;
      gives[i] = reachM2 * r1 * r1 * fric / (fric * fric + f * f);
    }
    for (let i = 0; i < c; i++) {
      own[i] = g.area[i]!;
      for (let q = 0; q < 4; q++) spreads[4 * i + q] = 0.5 * (gives[i]! + gives[g.nb[4 * i + q]!]!) * g.geo[4 * i + q]!;
    }
    held.set(p);
    st.tower.prepare(spreads, still, own);
    for (let step = 0; step < 3; step++) {
      g.skewInto(held, spreads, across);
      for (let i = 0; i < c; i++) b[i] = pushed[i]! * g.area[i]! + across[i]!;
      st.tower.run(b, held, 1);
    }
    p.set(held);
  }

  for (let i = 0; i < c; i++) {
    const dx = g.dir[3 * i]!, dy = g.dir[3 * i + 1]!, dz = g.dir[3 * i + 2]!;
    const f = 2 * om * dz;
    pushAt(i, gradP);
    const ex = gradP[0]!, ey = gradP[1]!, ez = gradP[2]!;
    const cx = dy * ez - dz * ey, cy = dz * ex - dx * ez, cz = dx * ey - dy * ex;
    const fric = frictionAt(i, ex, ey, ez, f);
    const dn = 1 / (fric * fric + f * f + 1e-30);
    let vx = (ex * fric - cx * f) * dn;
    let vy = (ey * fric - cy * f) * dn;
    let vz = (ez * fric - cz * f) * dn;

    g.gradAt(wide, i, gradT, 0);
    const gtx = gradT[0]! * r1, gty = gradT[1]! * r1, gtz = gradT[2]! * r1;
    const fl = Math.abs(f) < 3e-5 ? 3e-5 * (f < 0 ? -1 : 1) : f;
    const thScale = r.gravityMS2 * 1500 / (fl * 285);
    const thx = (dy * gtz - dz * gty) * thScale;
    const thy = (dz * gtx - dx * gtz) * thScale;
    const thz = (dx * gty - dy * gtx) * thScale;
    const sCor = smooth(0.8e-5, 5e-5, Math.abs(f));
    const thLen = Math.sqrt(thx * thx + thy * thy + thz * thz);
    const thCap = Math.min(18 / Math.max(thLen, 1e-6), 1) * sCor;
    vx += thx * thCap; vy += thy * thCap; vz += thz * thCap;

    // source: equatorial superrotation on tidally locked worlds (Showman & Polvani 2011; photoreal/tools/objects/planet-climate)
    const evx = eastVec[3 * i]!, evy = eastVec[3 * i + 1]!, evz = eastVec[3 * i + 2]!;
    if (swing) {
      const sr = r.sky.spinWay * 7 * (1 - dz * dz);
      vx += evx * sr; vy += evy * sr; vz += evz * sr;
    }

    const ghx = relief[3 * i]! * r1, ghy = relief[3 * i + 1]! * r1, ghz = relief[3 * i + 2]! * r1;
    const slopeMag = Math.sqrt(ghx * ghx + ghy * ghy + ghz * ghz);
    if (slopeMag > 1e-5) {
      const nx = ghx / slopeMag, ny = ghy / slopeMag, nz = ghz / slopeMag;
      const into = vx * nx + vy * ny + vz * nz;
      if (into > 0) {
        const stop = smooth(0.0008, 0.012, slopeMag) * 0.6;
        vx -= nx * into * stop; vy -= ny * into * stop; vz -= nz * into * stop;
        const ax = dy * nz - dz * ny, ay = dz * nx - dx * nz, az = dx * ny - dy * nx;
        const sgn = vx * ax + vy * ay + vz * az >= 0 ? 1 : -1;
        vx += ax * sgn * into * stop * 0.6;
        vy += ay * sgn * into * stop * 0.6;
        vz += az * sgn * into * stop * 0.6;
      }
    }

    u3[3 * i] = vx; u3[3 * i + 1] = vy; u3[3 * i + 2] = vz;

    uE[i] = vx * evx + vy * evy + vz * evz;
    uN[i] = vx * northVec[3 * i]! + vy * northVec[3 * i + 1]! + vz * northVec[3 * i + 2]!;

    const gtMag = Math.sqrt(gtx * gtx + gty * gty + gtz * gtz);
    gu[i] = Math.min(gtMag / 8e-6, 1.1) * sCor;
    us[i] = Math.max(0, vx * ghx + vy * ghy + vz * ghz);

    // source: Sverdrup balance beta*v = f*dw/dz drying horse-latitude west coasts (Rodwell & Hoskins 2001)
    const fa = Math.max(Math.abs(f), 2.5e-5);
    const poleward = uN[i]! * (dz >= 0 ? 1 : -1);
    const cosLat = Math.sqrt(Math.max(0, 1 - dz * dz));
    hv[i] = clamp(beta * cosLat * poleward / fa * 3e6 * smooth(0.02, 0.25, Math.abs(dz)), -6, 6);
  }

  if (swing) {
    hvOut.fill(0);
  } else {
    const blurRounds = Math.max(1, Math.round((g.n / 32) * (g.n / 32)));
    g.blur(hv, blurRounds, hvOut);
  }
}
