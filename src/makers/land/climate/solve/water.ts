import { pressureSlopePaK } from '../../../../core/physics/matter/vapour';
import {
  EARTH_GRAVITY_MS2,
  EARTH_PRESSURE_PA,
  EARTH_YEAR_S,
  aboveZero,
  clamp,
  exp,
  qsatKgM3,
  sat,
  shareBelow,
  smooth,
} from '../../../../universe/systems/air/climate/math';
import { LATENT_VAPOUR_JKG } from '../../../../universe/systems/air/climate/heat-laws';
import { redness } from '../../../../universe/systems/air/climate/record';
import { cellAlbedo } from './albedo';
import {
  MONTHS,
  SOIL_CAPACITY_KGM2,
  WEATHER_SPREAD_K,
  type SolverState,
  type WaterBudget,
} from './state';

export function waterMonth(
  st: SolverState,
  m: number,
  dt: number,
  vap: Float32Array,
  soil: Float32Array,
  snow: Float32Array,
  bud: WaterBudget,
  a2: number,
  hasSea: boolean,
  groundHeatWm2: Float32Array,
): void {
  const g = st.grid, r = st.record, c = g.c;
  if (!r.hasWater || !hasSea) {
    st.rain[m]!.fill(0);
    st.evap[m]!.fill(0);
    st.pet[m]!.fill(0);
    st.run[m]!.fill(0);
    st.snow[m]!.fill(0);
    st.flake[m]!.fill(0);
    st.seaIce[m]!.fill(0);
    st.soil[m]!.fill(0);
    st.vap[m]!.fill(0);
    st.hum[m]!.fill(0);
    const dryCloud = clamp(0.02 + 0.06 * Math.min(r.pressurePa / EARTH_PRESSURE_PA, 2), 0, 0.14);
    st.cloud[m]!.fill(dryCloud);
    st.heaps[m]!.fill(0);
    st.decks[m]!.fill(0);
    st.high[m]!.fill(dryCloud);
    return;
  }

  const rad = r.radiusM, red = redness(r);
  const u3 = st.wind3[m]!, gust = st.gust[m]!, tm = st.t[m]!;
  const slope = st.upslope[m]!, heave = st.heave[m]!, sunF = st.sunF[m]!, sunMu = st.sunMu[m]!;
  const sea = st.sea, h = st.h, area = g.area, nb = g.nb, el = g.el, geo = g.geo, nrm = g.nrm;

  const dif = st.sDif, adv = st.sAdv, out = st.sOut;
  for (let i = 0; i < c; i++) {
    let sOut = 0;
    const o4 = 4 * i;
    const hi = h[i]!;
    for (let q = 0; q < 4; q++) {
      const j = nb[o4 + q]!;
      const lo = i < j ? i : j, hiIdx = i < j ? j : i;
      const no = 12 * i + 3 * q;
      const vx = u3[3 * lo]! + u3[3 * hiIdx]!;
      const vy = u3[3 * lo + 1]! + u3[3 * hiIdx + 1]!;
      const vz = u3[3 * lo + 2]! + u3[3 * hiIdx + 2]!;
      const vDotN = 0.3 * (vx * nrm[no]! + vy * nrm[no + 1]! + vz * nrm[no + 2]!);
      const fl = vDotN * el[o4 + q]! * rad;
      if (fl > 0) sOut += fl;
      adv[o4 + q] = fl < 0 ? -fl : 0;
      const dh = Math.abs(hi - h[j]!);
      const hm = hi > h[j]! ? hi : h[j]!;
      dif[o4 + q] = (1e6 + 3e6 * 0.5 * (gust[lo]! + gust[hiIdx]!)) * geo[o4 + q]! * exp(-dh / 900) * exp(-hm / 2500);
    }
    out[i] = sOut;
  }

  const full = st.sFull, pet = st.sPet, sup = st.sSup;
  const ev0 = st.sEv0, ek = st.sEk;
  const qsArr = st.sQs, byArr = st.sBy;
  const pm = (m + MONTHS - 1) % MONTHS;
  const prevRain = st.rain[pm]!;
  const gam = 66 * (r.pressurePa / EARTH_PRESSURE_PA);

  for (let i = 0; i < c; i++) {
    const t = tm[i]!;
    const qs = qsatKgM3(t);
    qsArr[i] = qs;
    const fCol = Math.max(qs * 2500 * (EARTH_GRAVITY_MS2 / Math.max(r.gravityMS2, 0.2)), 1e-4);
    full[i] = fCol;
    const fRatio = Math.max(fCol / 62, 1e-4);
    byArr[i] = Math.sqrt(fRatio * Math.sqrt(fRatio));
    const s = sunF[i]!;
    const al = cellAlbedo(st, i, m, sunMu[i]!, red);
    const cl = st.cloud[m]![i]!;
    // source: Priestley & Taylor 1972 equilibrium evaporation (1.26 factor)
    const netWm2 = 0.80 * s * (1 - al) - (38 + 55 * (1 - cl));
    const availableWm2 = Math.max(0, netWm2 - groundHeatWm2[i]!);
    const eSlope = pressureSlopePaK(t);
    const e = 1.26 * eSlope / Math.max(eSlope + gam, 1e-6) * availableWm2 / LATENT_VAPOUR_JKG * smooth(262, 276, t);
    pet[i] = e;
    const wFrac = soil[i]! / SOIL_CAPACITY_KGM2;
    const maxLandSup = (soil[i]! / dt + 0.5 * prevRain[i]!) * 0.95;
    sup[i] = Math.min(e * Math.min(wFrac / 0.35, 1), maxLandSup);

    const vx = u3[3 * i]!, vy = u3[3 * i + 1]!, vz = u3[3 * i + 2]!;
    const gs = 3 + 4.5 * gust[i]!;
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz + gs * gs);
    const ice = shareBelow(t - 270.6, 2.2);
    const kEv = 1.35e-3 * sp * sea[i]! * (1 - 0.95 * ice);
    const lim = (0.95 * s * 0.75 / LATENT_VAPOUR_JKG + 2e-5) * sea[i]!;
    const eSea = Math.min(kEv * qs * 0.4, lim);
    ev0[i] = eSea + sup[i]! * (1 - sea[i]!);
    ek[i] = eSea * 0.55 / fCol;
  }

  // source: Bretherton, Peters & Back 2004 column-humidity precipitation law + Smith & Barstad 2004 orographic lift
  const day = 1 / 86400;
  const lid = 14 * day;
  const x = st.sX, old = st.sOld;
  x.set(vap); old.set(vap);
  const own = st.sOwn, b = st.sB, ks = st.sKs;

  for (let iter = 0; iter < 4; iter++) {
    g.skewInto(x, dif, ks);
    for (let i = 0; i < c; i++) {
      const f = full[i]!, w = x[i]!, hv = Math.min(w / f, 1.6) + 0.15 * heave[i]! / 3;
      const pRaw = exp(11.4 * (Math.min(hv, 1.5) - 0.522)) * day * byArr[i]!;
      const g1 = 1 / (1 + pRaw / lid);
      const pConv = pRaw * g1;
      const qs = qsArr[i]!;
      const lift = 0.04 * slope[i]! * qs * smooth(0.25, 0.85, hv);
      const satLim = 0.82 * f;
      const ov = w > satLim ? (w - satLim) / 21600 : 0;
      const dov = w > satLim ? 1 / 21600 : 0;
      const p1 = Math.min(pConv + lift + ov, w / 14400);
      const dp =
        Math.min(11.4 / f * pConv * g1, p1 / Math.max(w, 1e-6) * 12) +
        (hv > 0.25 && hv < 0.85 ? 0.04 * slope[i]! * qs * 1.6 / f : 0) +
        dov;
      const cellArea = area[i]! * a2;
      own[i] = out[i]! + (dp + ek[i]! + 1 / dt) * cellArea;
      b[i] = (ev0[i]! - p1 + dp * w + old[i]! / dt) * cellArea + ks[i]!;
    }
    st.tower.solve(dif, adv, own, b, x, 1);
    for (let i = 0; i < c; i++) if (x[i]! < 0) x[i] = 0;
  }

  g.skewInto(x, dif, ks);
  const fall = st.sFall;
  let wetSum = 0, owedSum = 0;
  for (let i = 0; i < c; i++) {
    const cellArea = area[i]! * a2;
    let flow = ks[i]! - out[i]! * x[i]!;
    const o4 = 4 * i;
    for (let q = 0; q < 4; q++) {
      const j = nb[o4 + q]!;
      flow += adv[o4 + q]! * x[j]! + dif[o4 + q]! * (x[j]! - x[i]!);
    }
    const p = ev0[i]! - ek[i]! * x[i]! + flow / cellArea - (x[i]! - old[i]!) / dt;
    fall[i] = p;
    if (p > 0) wetSum += p * cellArea;
    else owedSum -= p * cellArea;
  }
  const keep = clamp((wetSum - owedSum) / Math.max(wetSum, 1e-9), 0, 1);
  bud.clipped += owedSum * dt;

  const subSteps = Math.max(1, Math.min(12, Math.ceil(dt / (35 * 86400))));
  const dtSub = dt / subSteps;
  const drainFrac = 1 - exp(-dtSub / (90 * 86400));

  for (let i = 0; i < c; i++) {
    const cellArea = area[i]! * a2;
    const eTot = ev0[i]! - ek[i]! * x[i]!;
    const p = Math.max(0, fall[i]!) * keep;
    const t = tm[i]!;
    const fl = shareBelow(t - 274.2, WEATHER_SPREAD_K);
    const land = 1 - sea[i]!;
    const sIce = sea[i]! * shareBelow(t - 270.6, 2.2);
    const se = (ev0[i]! - sup[i]! * land) - ek[i]! * x[i]!;
    const snRate = p * fl * (sea[i]! > 0.5 ? shareBelow(t - 270.6, 2.2) : 1);
    const meltRate = 4.5 / 86400 * aboveZero(t - 273.15, WEATHER_SPREAD_K);
    const le = sup[i]!;

    let snVal = snow[i]!;
    let soilVal = soil[i]!;
    let gwVal = st.ground[i]!;
    let runSum = 0;

    if (land > 0) {
      for (let sub = 0; sub < subSteps; sub++) {
        const have = snVal + snRate * dtSub;
        const melt = Math.min(meltRate * dtSub, have);
        snVal = have - melt;
        const w = soilVal + (p - le) * dtSub - snRate * dtSub + melt;
        const over = w > SOIL_CAPACITY_KGM2 ? w - SOIL_CAPACITY_KGM2 : 0;
        const lo = w < SOIL_CAPACITY_KGM2 ? w : SOIL_CAPACITY_KGM2;
        soilVal = lo > 0 ? lo : 0;
        const need = lo < 0 ? -lo : 0;
        gwVal += over - need;
        const qDrain = Math.max(gwVal, 0) * drainFrac;
        gwVal -= qDrain;
        runSum += qDrain;
      }
      st.run[m]![i] = runSum / dt;
    } else {
      for (let sub = 0; sub < subSteps; sub++) {
        const have = snVal + snRate * dtSub;
        const melt = Math.min(meltRate * dtSub, have);
        snVal = have - melt;
      }
      soilVal = SOIL_CAPACITY_KGM2;
      st.run[m]![i] = 0;
    }
    snow[i] = snVal;
    soil[i] = soilVal;
    st.ground[i] = gwVal;

    const wMass = cellArea * dt;
    bud.seaRain += p * wMass * sea[i]!;
    bud.landRain += p * wMass * land;
    bud.seaEvap += se * wMass;
    bud.landEvap += le * land * wMass;
    bud.runoff += st.run[m]![i]! * land * wMass;

    st.rain[m]![i] = p;
    st.evap[m]![i] = eTot;
    st.flake[m]![i] = fl;
    st.seaIce[m]![i] = sIce;
    st.snow[m]![i] = snVal;
    st.soil[m]![i] = soilVal / SOIL_CAPACITY_KGM2;
    st.vap[m]![i] = x[i]!;
    st.pet[m]![i] = pet[i]!;

    const hCol = clamp(x[i]! / full[i]! + 0.15 * heave[i]! / 3, 0, 1.2);
    st.hum[m]![i] = hCol;
    // source: Klein & Hartmann 1993 marine stratocumulus under cool subsiding air
    const sheet = 0.40 * sea[i]! * smooth(0.62, 0.40, hCol) * smooth(303, 291, t) * Math.max(0, 1 - gust[i]!);
    const totalCloud = Math.min(0.97, 0.18 + 0.78 * smooth(0.26, 0.86, hCol) + sheet);
    st.cloud[m]![i] = totalCloud;

    const rainMYr = p * EARTH_YEAR_S * 1e-3;
    const upBoost = sat(slope[i]! * 15);
    st.heaps[m]![i] = clamp(
      (0.05 + 0.34 * sat(hCol) * smooth(276, 296, t) + 0.14 * upBoost * sat(hCol)) * (1 - 0.5 * sheet),
      0.01,
      0.55,
    );
    st.decks[m]![i] = clamp(
      sheet + 0.45 * gust[i]! * smooth(0.25, 0.85, hCol) + 0.35 * upBoost * sat(hCol) + 0.25 * smooth(272, 260, t) * sat(hCol),
      0,
      0.88,
    );
    st.high[m]![i] = clamp(0.06 + 0.42 * sat(rainMYr / 1.8) + 0.18 * gust[i]!, 0, 0.75);
  }
  vap.set(x);
}
