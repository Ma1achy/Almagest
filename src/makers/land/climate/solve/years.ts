import { annualStores, CARRIED_SNOW_KGM2 } from './annual';
import { temperatureKFromFlux } from '../../../../core/physics/light/stellar';
import { EARTH_YEAR_S, PI, clamp, mix, meanShareBelow, pressureOpticalScale, shareBelow, smooth } from '../../../../universe/systems/air/climate/math';
import { redness, spanS } from '../../../../universe/systems/air/climate/record';
import { solveCurrents, spreadHeat } from './currents';
import { cellAlbedo } from './albedo';
import {
  MAX_TEMPERATURE_K,
  MIN_TEMPERATURE_K,
  MONTHS,
  emptyBudget,
  evalLostRadiation,
  monthlySun,
  sinkWeight,
  sunsOfMonth,
  updateWarmMax,
  vapourFullKgM2,
  type AnnualBudget,
  type SolverState,
} from './state';
import { waterMonth } from './water';
import { blowMonth, windColumns } from './wind';

// source: ESTIMATE, existing land storage equivalent to 2 m of soil at 2 MJ/(m³ K); volumetric capacity about 1–3 MJ/(m³ K) across dry to wet soils.
const LAND_HEAT_CAPACITY_JM2K = 4e6;

const GREENHOUSE_MOST = 40;
const GREENHOUSE_HALVINGS = 24;
// source: ESTIMATE, twice the distance at which seven of eight generated worlds end after two fine years
const SETTLED_K = 1;
const SETTLED_WM2 = 1;
const MOST_FURTHER_YEARS = 3;

const FREEZING_K = 270.6;
const FREEZING_SPREAD_K = 2.2;
const ICE_HEAT_CAPACITY_JM2K = 3.0e7;
const HEAT_ROUNDS = 3;

function meanSeaLevelOf(st: SolverState): number {
  let mean = 0;
  for (const month of st.slMonth) mean += st.grid.mean(month) / MONTHS;
  return mean;
}

function fitGreenhouse(st: SolverState, sl: Float32Array, pScale: number, balanceWm2: number, meanSeaLevelK: number): void {
  const g = st.grid, lift = st.record.lapseKM * 0.4;
  const warmer = clamp(meanSeaLevelK - meanSeaLevelOf(st), -40, 40);
  const lost = (greenhouse: number, shiftK: number) => {
    let sum = 0;
    for (let i = 0; i < g.c; i++) {
      const loss = evalLostRadiation(greenhouse, pScale, sl[i]! + shiftK - lift * st.h[i]!);
      sum += loss.lostWm2 * g.area[i]!;
    }
    return sum / (4 * PI);
  };
  const absorbed = balanceWm2 + lost(st.greenhouse, 0);
  let lo = 0, hi = GREENHOUSE_MOST;
  for (let k = 0; k < GREENHOUSE_HALVINGS; k++) {
    const mid = (lo + hi) / 2;
    if (lost(mid, warmer) > absorbed) lo = mid;
    else hi = mid;
  }
  st.greenhouse = hi === GREENHOUSE_MOST ? hi : lo;
  for (let i = 0; i < g.c; i++) sl[i] = clamp(sl[i]! + warmer, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K);
}

export function* runYears(st: SolverState, years: number, fresh: boolean, returnHeatWm2 = 0, accelerate = false): Generator<void, AnnualBudget> {
  const g = st.grid, r = st.record, c = g.c;
  const red = redness(r), a2 = r.radiusM * r.radiusM, lapse = r.lapseKM;
  const span = spanS(r), dt = span / MONTHS;
  const pScale = pressureOpticalScale(r.pressurePa);
  let hasSea = false;
  for (let i = 0; i < c; i++) if (st.sea[i]! > 0.5) { hasSea = true; break; }

  for (let m = 0; m < MONTHS; m++) {
    const sf = st.sunF[m]!, sm = st.sunMu[m]!, places = sunsOfMonth(r.sky, m);
    const byHeight = new Map<number, [number, number]>();
    for (let i = 0; i < c; i++) {
      const dz = g.dir[3 * i + 2]!, met = r.sky.locked ? undefined : byHeight.get(dz);
      const [flux, mu] = met ?? monthlySun(r.sky, g.dir[3 * i]!, dz, places);
      if (!met) byHeight.set(dz, [flux, mu]);
      sf[i] = flux; sm[i] = mu;
    }
  }
  yield;

  const dif = new Float32Array(4 * c), carry = new Float32Array(c);
  const airHold = r.pressurePa / Math.max(r.gravityMS2, 0.2) * r.heatCapacityJKgK;
  const hold = new Float32Array(c);
  for (let i = 0; i < c; i++) {
    hold[i] = airHold + mix(LAND_HEAT_CAPACITY_JM2K, r.hasWater ? 4.1e6 * 60 : LAND_HEAT_CAPACITY_JM2K, st.sea[i]!);
  }

  const nil = new Float32Array(4 * c);
  const sl = fresh ? new Float32Array(c) : st.low.slice();
  if (fresh) {
    for (let i = 0; i < c; i++) {
      let sMean = 0;
      for (let m = 0; m < MONTHS; m++) sMean += st.sunF[m]![i]! / MONTHS;
      const eqT = Math.max(Math.sqrt(1000), temperatureKFromFlux(Math.max(0, sMean) * 0.72));
      sl[i] = clamp(eqT * (1 + 0.12 * Math.min(st.greenhouse * pScale, 3)), 70, 900);
    }
    for (let m = 0; m < MONTHS; m++) {
      const tm = st.t[m]!, sm = st.soil[m]!;
      for (let i = 0; i < c; i++) {
        tm[i] = Math.max(40, sl[i]! - lapse * st.h[i]!);
        sm[i] = r.hasWater ? 0.4 : 0;
      }
    }
  }

  const b = new Float32Array(c), own = new Float32Array(c), sk = new Float32Array(c), b2 = new Float32Array(c);
  if (fresh) {
    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < c; i++) {
        let sAbs = 0;
        for (let m = 0; m < MONTHS; m++) {
          sAbs += st.sunF[m]![i]! * (1 - cellAlbedo(st, i, m, st.sunMu[m]![i]!, red)) / MONTHS;
        }
        const loss = evalLostRadiation(st.greenhouse, pScale, sl[i]! - 0.4 * lapse * st.h[i]!);
        own[i] = loss.slopeWm2K * g.area[i]!;
        b[i] = (sAbs - loss.lostWm2 + loss.slopeWm2K * sl[i]!) * g.area[i]!;
      }
      spreadHeat(st, sl, carry, dif);
      st.tower.prepare(dif, nil, own);
      for (let rep = 0; rep < 3; rep++) {
        g.skewInto(sl, dif, sk);
        for (let i = 0; i < c; i++) b2[i] = b[i]! + sk[i]!;
        st.tower.run(b2, sl, 2);
      }
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]!, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K);
      for (let m = 0; m < MONTHS; m++) {
        const tm = st.t[m]!;
        for (let i = 0; i < c; i++) tm[i] = Math.max(40, sl[i]! - lapse * st.h[i]!);
      }
      updateWarmMax(st);
    }
    yield;
  } else {
    updateWarmMax(st);
  }

  const holdSoil = fresh ? new Float32Array(c).fill(r.hasWater ? 75 : 0) : st.store.slice();
  const snow = fresh ? new Float32Array(c) : st.snow[MONTHS - 1]!.slice();
  const vap = fresh ? new Float32Array(c) : st.vap[MONTHS - 1]!.slice();
  if (fresh && r.hasWater) {
    for (let i = 0; i < c; i++) vap[i] = 0.5 * vapourFullKgM2(r, st.t[0]![i]!);
  }
  const adv = new Float32Array(4 * c);
  const advScaled = new Float32Array(4 * c);
  const cool = new Float32Array(c);
  const deep = new Float32Array(c);
  let tame = 1, back = returnHeatWm2;
  let radiationBalanceWm2 = 0, budget = emptyBudget();
  if (!fresh) solveCurrents(st, adv, cool, deep, sl, hasSea);

  const parch = fresh ? new Float32Array(c).fill(r.hasWater ? 0.4 : 1.0) : st.parch.slice();
  const nearRounds = Math.max(1, Math.round(12 * (g.n / 32) * (g.n / 32)));
  const nearWide = g.wide(st.sea, nearRounds);
  const near = new Float32Array(c);
  for (let i = 0; i < c; i++) near[i] = 0.05 + smooth(0.95, 0.4, nearWide[i]!);

  const hs = g.blur(st.h, Math.max(1, Math.round(2 * Math.max(1, g.n / 64))));
  const wind = windColumns(st, hs);
  const before = new Float32Array(c), low = new Float32Array(c);
  const groundHeatWm2 = new Float32Array(c);
  const used = new Float32Array(c), owed = new Float32Array(c);
  const frozenAt = (sea: number, kelvin: number) => r.hasWater ? sea * shareBelow(kelvin - FREEZING_K, FREEZING_SPREAD_K) : 0;
  // source: the mean of the capacity over the way from one warmth to the other, so that a year that ends where it began has stored nothing
  const meanCapacity = (i: number, from: number, to: number) => {
    if (!r.hasWater || st.sea[i] === 0) return hold[i]!;
    const ice = airHold + ICE_HEAT_CAPACITY_JM2K;
    return hold[i]! + (ice - hold[i]!) * (st.sea[i]! * meanShareBelow(from - FREEZING_K, to - FREEZING_K, FREEZING_SPREAD_K));
  };
  const left = new Float32Array(c), held = new Float32Array(c);

  let stores: ReturnType<typeof annualStores> | undefined;
  for (let yr = 0, until = years; yr < until; yr++) {
    const correctHeat = fresh && yr + 3 < years;
    if (accelerate && !correctHeat && (!fresh || yr > 0)) stores ??= annualStores(st, sl, snow, holdSoil, parch, FREEZING_K);
    const snow0 = snow.slice(), soil0 = holdSoil.slice(), vap0 = vap.slice(), ground0 = st.ground.slice();
    const bud = yr ? emptyBudget() : budget;
    let gain = 0;
    left.fill(0); held.fill(0);
    spreadHeat(st, sl, carry, dif);

    for (let m = 0; m < MONTHS; m++) {
      const sf = st.sunF[m]!, sm = st.sunMu[m]!;
      before.set(sl);
      let advUse = adv;
      if (tame < 1) {
        for (let k = 0; k < adv.length; k++) advScaled[k] = adv[k]! * tame;
        advUse = advScaled;
      }
      for (let i = 0; i < c; i++) {
        const up = st.sea[i]!, t0 = before[i]!;
        const q = sf[i]! * (1 - cellAlbedo(st, i, m, sm[i]!, red));
        const { lostWm2: l, slopeWm2K: k } = evalLostRadiation(st.greenhouse, pScale, t0 - 0.4 * lapse * st.h[i]!);
        const w = tame * cool[i]! * (1 - frozenAt(up, t0));
        const o4 = 4 * i;
        const carried = tame * (adv[o4]! + adv[o4 + 1]! + adv[o4 + 2]! + adv[o4 + 3]!);
        b[i] = (q - l + k * t0 + w * deep[i]! + back * up * sinkWeight(t0) * near[i]! + owed[i]! / dt) * g.area[i]!;
        own[i] = (k + w) * g.area[i]! + carried;
      }
      st.tower.prepareEdges(dif, advUse);
      for (let round = 0; round < HEAT_ROUNDS; round++) {
        for (let i = 0; i < c; i++) {
          used[i] = meanCapacity(i, before[i]!, round ? sl[i]! : before[i]!);
          sk[i] = own[i]! + used[i]! / dt * g.area[i]!;
          b2[i] = b[i]! + used[i]! / dt * before[i]! * g.area[i]!;
        }
        st.tower.prepareOwn(sk);
        for (let rep = 0; rep < 2; rep++) {
          g.skewInto(sl, dif, sk);
          for (let i = 0; i < c; i++) sk[i] = b2[i]! + sk[i]!;
          st.tower.run(sk, sl, 1);
        }
      }
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]!, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K);
      for (let i = 0; i < c; i++) {
        const changeK = sl[i]! - before[i]!;
        const capacity = meanCapacity(i, before[i]!, sl[i]!);
        owed[i] = (used[i]! - capacity) * changeK;
        if (correctHeat) left[i] = left[i]! + changeK * capacity * g.area[i]! / span;
      }

      const pm = (m + MONTHS - 1) % MONTHS;
      for (let i = 0; i < c; i++) {
        const land = 1 - st.sea[i]!;
        const hot = r.hasWater ? 9 * parch[i]! * smooth(120, 420, sf[i]!) : 0;
        const chill = r.hasWater ? 5 * smooth(5, 40, st.snow[pm]![i]!) * smooth(160, 20, sf[i]!) : 0;
        groundHeatWm2[i] = land > 0 ? LAND_HEAT_CAPACITY_JM2K * (sl[i]! - before[i]!) / dt : 0;
        low[i] = sl[i]! + land * (hot - chill);
        st.slMonth[m]![i] = low[i]!;
        const tVal = Math.max(40, low[i]! - lapse * st.h[i]!);
        st.t[m]![i] = tVal;
        if (tVal > st.warmMax[i]!) st.warmMax[i] = tVal;
      }

      if (hasSea && r.hasWater) {
        let took = 0, wSink = 0;
        for (let i = 0; i < c; i++) {
          if (st.sea[i]! < 0.5) continue;
          const fr = shareBelow(before[i]! - FREEZING_K, FREEZING_SPREAD_K);
          let q = cool[i]! * (1 - fr) * (sl[i]! - deep[i]!) * g.area[i]!;
          const o4 = 4 * i;
          for (let z = 0; z < 4; z++) q += adv[o4 + z]! * (sl[i]! - sl[g.nb[o4 + z]!]!);
          took += q;
          wSink += sinkWeight(sl[i]!) * near[i]! * g.area[i]!;
        }
        const need = took * tame / Math.max(wSink, 1e-6);
        back = clamp(need, -60, 160);
        if (need > 160) tame = Math.max(tame * (160 / need), 0.02);
        else tame = Math.min(tame * 1.15, 1);
      } else {
        back = 0;
      }

      blowMonth(st, m, low, wind);
      waterMonth(st, m, dt, vap, holdSoil, snow, bud, a2, hasSea, groundHeatWm2);

      if (correctHeat) for (let i = 0; i < c; i++) {
        const loss = evalLostRadiation(st.greenhouse, pScale, sl[i]!);
        held[i] = held[i]! + loss.slopeWm2K / MONTHS;
      }
      for (let i = 0; i < c; i++) {
        const loss = evalLostRadiation(st.greenhouse, pScale, sl[i]! - 0.4 * lapse * st.h[i]!);
        gain += g.area[i]! * (sf[i]! * (1 - cellAlbedo(st, i, m, sm[i]!, red)) - loss.lostWm2);
      }
      yield;
    }

    const annScale = EARTH_YEAR_S / span;
    for (let i = 0; i < c; i++) {
      const gained = Math.min(snow[i]!, Math.max(0, snow[i]! - snow0[i]!));
      st.ice[i] = yr === 0 && fresh ? 0 : gained * annScale;
      if (snow[i]! > CARRIED_SNOW_KGM2) {
        const excess = snow[i]! - CARRIED_SNOW_KGM2;
        snow[i] = CARRIED_SNOW_KGM2;
        bud.iceGrowth += excess * g.area[i]! * a2 * (1 - st.sea[i]!);
      }
    }

    let groundDiff = 0, airDiff = 0;
    for (let i = 0; i < c; i++) {
      const land = 1 - st.sea[i]!;
      const areaM2 = g.area[i]! * a2;
      groundDiff += ((holdSoil[i]! - soil0[i]!) + (st.ground[i]! - ground0[i]!)) * areaM2 * land + (snow[i]! - snow0[i]!) * areaM2 * land;
      airDiff += (vap[i]! - vap0[i]!) * areaM2;
    }
    bud.groundChange = groundDiff;
    bud.airChange = airDiff;
    const kYr = EARTH_YEAR_S / span * 1e-15;
    bud.seaEvap *= kYr; bud.seaRain *= kYr; bud.landEvap *= kYr; bud.landRain *= kYr;
    bud.runoff *= kYr; bud.iceGrowth *= kYr; bud.groundChange *= kYr; bud.airChange *= kYr; bud.clipped *= kYr;
    budget = bud;
    radiationBalanceWm2 = gain / MONTHS / (4 * PI);

    if (r.hasWater) {
      const nowDry = new Float32Array(c);
      for (let i = 0; i < c; i++) {
        let sMean = 0;
        for (let m = 0; m < MONTHS; m++) sMean += st.soil[m]![i]! / MONTHS;
        nowDry[i] = 1 - smooth(0.05, 0.6, sMean);
      }
      const wideDry = g.wide(nowDry, Math.max(1, Math.round(4 * (g.n / 32) * (g.n / 32))));
      for (let i = 0; i < c; i++) parch[i] = 0.5 * (parch[i]! + wideDry[i]!);
    }

    if (correctHeat) {
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        own[i] = held[i]! * g.area[i]! + adv[o4]! + adv[o4 + 1]! + adv[o4 + 2]! + adv[o4 + 3]!;
      }
      const up = new Float32Array(c);
      st.tower.solve(dif, adv, own, left, up, 5);
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]! + clamp(up[i]!, -12, 12) * 0.9, MIN_TEMPERATURE_K, MAX_TEMPERATURE_K);
    }
    const off = 'meanSeaLevelK' in r.warmth ? Math.abs(meanSeaLevelOf(st) - r.warmth.meanSeaLevelK) : 0;
    if (!fresh && yr + 1 === until && until < years + MOST_FURTHER_YEARS && (off > SETTLED_K || Math.abs(radiationBalanceWm2) > SETTLED_WM2)) until++;
    if (yr + 1 < until) {
      if ('meanSeaLevelK' in r.warmth) fitGreenhouse(st, sl, pScale, radiationBalanceWm2, r.warmth.meanSeaLevelK);
      if (stores) for (const store of stores) store.advance();
      updateWarmMax(st);
      solveCurrents(st, adv, cool, deep, sl, hasSea);
    }
  }

  st.low = sl;
  st.parch = parch;
  st.store = holdSoil;
  return { returnHeatWm2: back, radiationBalanceWm2, budget };
}
