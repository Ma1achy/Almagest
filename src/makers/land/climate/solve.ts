import { EARTH_GRAVITY_MS2, EARTH_OMEGA_RADS, EARTH_PRESSURE_PA, EARTH_YEAR_S, HALF_PI, PI, STEFAN_WM2K4, TAU, aboveZero, asin, clamp, cos, eastOf, exp, iceAlbedo, mix, pow, pressureOpticalScale, qsatKgM3, sat, shareBelow, sin, smooth, snowAlbedo } from './math';
import type { Vector3 } from '../../../core/light/sunlight';
import { ClimateGrid, Tower, gridOf, towerOf } from './grid';
import {
  airDensityKgM3,
  greenhouseFromWarmth,
  hasSeasonalOrbit,
  redness,
  spanS,
  spinRadS,
  type ClimateRecord,
} from './record';
import { LATENT_VAPOUR_JKG, greyDepth, lostSlope, lostWm2, spreadWm2K } from './heat-laws';
import { sunHeightAt, type ClimateSky } from './sky';

export const MONTHS = 12;

// source: day-to-day temperature spread within a month, K (positive-degree-day melt models, PRIOR 3 to 6 K)
const WEATHER_SPREAD_K = 4.5;
// source: Manabe soil bucket water capacity, kg/m^2 (mm)
const SOIL_CAPACITY_KGM2 = 150;

export interface WaterBudget {
  seaEvap: number;
  seaRain: number;
  landEvap: number;
  landRain: number;
  runoff: number;
  iceGrowth: number;
  groundChange: number;
  airChange: number;
  clipped: number;
}

export interface ClimateSolution {
  readonly record: ClimateRecord;
  readonly greenhouse: number;
  readonly cellsAFace: number;
  readonly heightM: Float32Array;
  readonly seaDepthM: Float32Array;
  readonly seaMask: Float32Array;
  readonly tempK: readonly Float32Array[];
  readonly seaLevelK: readonly Float32Array[];
  readonly rainKgM2S: readonly Float32Array[];
  readonly evapKgM2S: readonly Float32Array[];
  readonly petKgM2S: readonly Float32Array[];
  readonly runoffKgM2S: readonly Float32Array[];
  readonly vapourKgM2: readonly Float32Array[];
  readonly snowKgM2: readonly Float32Array[];
  readonly soilWet: readonly Float32Array[];
  readonly cloud: readonly Float32Array[];
  readonly heaps: readonly Float32Array[];
  readonly decks: readonly Float32Array[];
  readonly high: readonly Float32Array[];
  readonly humidity: readonly Float32Array[];
  readonly snowShare: readonly Float32Array[];
  readonly seaIce: readonly Float32Array[];
  readonly windEastMS: readonly Float32Array[];
  readonly windNorthMS: readonly Float32Array[];
  readonly gust: readonly Float32Array[];
  readonly upslopeMS: readonly Float32Array[];
  readonly heaveMmS: readonly Float32Array[];
  readonly sunWm2: readonly Float32Array[];
  readonly meanTempK: Float32Array;
  readonly meanSeaLevelK: Float32Array;
  readonly warmestMonthK: Float32Array;
  readonly coldestMonthK: Float32Array;
  readonly annualRainMYr: Float32Array;
  readonly annualPetMYr: Float32Array;
  readonly annualRunoffMYr: Float32Array;
  readonly meanWindEastMS: Float32Array;
  readonly meanWindNorthMS: Float32Array;
  readonly meanHumidity: Float32Array;
  readonly meanCloud: Float32Array;
  readonly meanHeaps: Float32Array;
  readonly meanDecks: Float32Array;
  readonly meanHigh: Float32Array;
  readonly currentWarmingK: Float32Array;
  readonly currentVelMS: Float32Array;
  readonly upwellingMS: Float32Array;
  readonly iceGrowthKgM2Yr: Float32Array;
  readonly glacierIce: Float32Array;
  readonly radiationBalanceWm2: number;
  readonly budget: WaterBudget;
}

export interface SolveOptions {
  n?: number;
  coarseYears?: number;
  fineYears?: number;
}

function emptyBudget(): WaterBudget {
  return {
    seaEvap: 0, seaRain: 0, landEvap: 0, landRain: 0,
    runoff: 0, iceGrowth: 0, groundChange: 0, airChange: 0, clipped: 0,
  };
}

// source: cold open ocean sinking weight for overturning return heat (photoreal/tools/objects/planet-climate/src/climate.rs)
function sinkWeight(kelvin: number): number {
  return smooth(290, 276, kelvin) * smooth(264, 271, kelvin) + 1e-3;
}

const SUNS_A_MONTH = 3;
const COMPANION_PLACES = 12;

interface MonthSun { sinDeclination: number; nearness: number }

export function sunsOfMonth(sky: ClimateSky, month: number): MonthSun[] {
  if (!hasSeasonalOrbit(sky)) return [{ sinDeclination: 0, nearness: 1 }];
  return Array.from({ length: SUNS_A_MONTH }, (_, k) => sunHeightAt(sky, (month + (k + 0.5) / SUNS_A_MONTH) / MONTHS));
}

// source: a companion's own round takes no whole number of years, so it is met at every longitude alike
function companionPlaces(sky: ClimateSky): MonthSun[] {
  return Array.from({ length: COMPANION_PLACES }, (_, k) => ({
    sinDeclination: sin(sky.tiltRad) * sin(TAU * (k + 0.5) / COMPANION_PLACES),
    nearness: 1,
  }));
}

// source: mean starlight on level ground over a day, W/m^2, and mean sunlit cosine (Milankovitch; Berger 1978)
export function monthlySun(sky: ClimateSky, dx: number, dz: number, places: readonly MonthSun[]): [number, number] {
  let fluxSum = 0, dayWeight = 0, cosSum = 0;
  const sl = clamp(dz, -1, 1);
  const cl = Math.sqrt(Math.max(1e-9, 1 - sl * sl));
  const add = (flux: number, meanCos: number, litShare: number) => {
    fluxSum += flux * meanCos;
    cosSum += flux * meanCos;
    dayWeight += flux * litShare;
  };
  for (const sun of sky.suns) {
    const at = sun.companion ? companionPlaces(sky) : places;
    for (const { sinDeclination: sd, nearness } of at) {
      const flux = sun.fluxWm2 * nearness / at.length;
      if (sky.locked && !sun.companion) {
        const mu = Math.max(dx, 0);
        add(flux, mu, mu > 0 ? 1 : 0);
        continue;
      }
      const cd = Math.sqrt(Math.max(0, 1 - sd * sd));
      const x = -(sl * sd) / Math.max(cl * cd, 1e-12);
      const h = x <= -1 ? PI : x >= 1 ? 0 : HALF_PI - asin(x);
      add(flux, Math.max(0, (h * sl * sd + cl * cd * sin(h)) / PI), h / PI);
    }
  }
  return [fluxSum, dayWeight > 0 ? Math.max(0.05, cosSum / dayWeight) : 0.05];
}

let _olrVal = 0;
let _olrSlope = 0;
function evalLostRadiation(greenhouse: number, pScale: number, kelvin: number): void {
  const tc = clamp(kelvin, 40, 2000), tau = greyDepth(greenhouse, pScale, tc);
  _olrVal = lostWm2(tau, tc);
  _olrSlope = Math.max(0.3, lostSlope(tau, tc));
}

// source: saturated water vapour column capacity, kg/m^2, ~2.5 km scale height on Earth (photoreal/tools/objects/planet-climate)
function vapourFullKgM2(r: ClimateRecord, kelvin: number): number {
  return qsatKgM3(kelvin) * 2500 * (EARTH_GRAVITY_MS2 / Math.max(r.gravityMS2, 0.2));
}

interface SolverState {
  record: ClimateRecord;
  greenhouse: number;
  grid: ClimateGrid;
  tower: Tower;
  h: Float32Array;
  depth: Float32Array;
  sea: Float32Array;
  t: Float32Array[];
  slMonth: Float32Array[];
  rain: Float32Array[];
  evap: Float32Array[];
  pet: Float32Array[];
  vap: Float32Array[];
  snow: Float32Array[];
  soil: Float32Array[];
  cloud: Float32Array[];
  heaps: Float32Array[];
  decks: Float32Array[];
  high: Float32Array[];
  hum: Float32Array[];
  wind3: Float32Array[];
  windE: Float32Array[];
  windN: Float32Array[];
  gust: Float32Array[];
  flake: Float32Array[];
  seaIce: Float32Array[];
  run: Float32Array[];
  upslope: Float32Array[];
  heave: Float32Array[];
  sunF: Float32Array[];
  sunMu: Float32Array[];
  cur: Float32Array;
  ice: Float32Array;
  rise: Float32Array;
  ground: Float32Array;
  warmMax: Float32Array;
  low: Float32Array;
  parch: Float32Array;
  store: Float32Array;
  back: number;
  balance: number;
  bud: WaterBudget;
  sDif: Float32Array;
  sAdv: Float32Array;
  sOut: Float32Array;
  sFull: Float32Array;
  sPet: Float32Array;
  sSup: Float32Array;
  sEv0: Float32Array;
  sEk: Float32Array;
  sQs: Float32Array;
  sBy: Float32Array;
  sX: Float32Array;
  sOld: Float32Array;
  sOwn: Float32Array;
  sB: Float32Array;
  sKs: Float32Array;
  sFall: Float32Array;
  sP: Float32Array;
  sHv: Float32Array;
}

function makeState(
  record: ClimateRecord,
  greenhouse: number,
  n: number,
  h: Float32Array,
  depth: Float32Array,
  sea: Float32Array,
): SolverState {
  const grid = gridOf(n);
  const tower = towerOf(n);
  const c = grid.c;
  const zero12 = (fill = 0) => Array.from({ length: MONTHS }, () => {
    const a = new Float32Array(c);
    if (fill !== 0) a.fill(fill);
    return a;
  });
  const initCloud = record.hasWater ? 0.42 : clamp(0.02 + 0.06 * Math.min(record.pressurePa / EARTH_PRESSURE_PA, 2), 0, 0.14);
  return {
    record,
    greenhouse,
    grid,
    tower,
    h,
    depth,
    sea,
    t: zero12(),
    slMonth: zero12(),
    rain: zero12(),
    evap: zero12(),
    pet: zero12(),
    vap: zero12(),
    snow: zero12(),
    soil: zero12(),
    cloud: zero12(initCloud),
    heaps: zero12(),
    decks: zero12(),
    high: zero12(),
    hum: zero12(),
    wind3: Array.from({ length: MONTHS }, () => new Float32Array(3 * c)),
    windE: zero12(),
    windN: zero12(),
    gust: zero12(),
    flake: zero12(),
    seaIce: zero12(),
    run: zero12(),
    upslope: zero12(),
    heave: zero12(),
    sunF: zero12(),
    sunMu: zero12(),
    cur: new Float32Array(3 * c),
    ice: new Float32Array(c),
    rise: new Float32Array(c),
    ground: new Float32Array(c),
    warmMax: new Float32Array(c),
    low: new Float32Array(c),
    parch: new Float32Array(c),
    store: new Float32Array(c),
    back: 0,
    balance: 0,
    bud: emptyBudget(),
    sDif: new Float32Array(4 * c),
    sAdv: new Float32Array(4 * c),
    sOut: new Float32Array(c),
    sFull: new Float32Array(c),
    sPet: new Float32Array(c),
    sSup: new Float32Array(c),
    sEv0: new Float32Array(c),
    sEk: new Float32Array(c),
    sQs: new Float32Array(c),
    sBy: new Float32Array(c),
    sX: new Float32Array(c),
    sOld: new Float32Array(c),
    sOwn: new Float32Array(c),
    sB: new Float32Array(c),
    sKs: new Float32Array(c),
    sFall: new Float32Array(c),
    sP: new Float32Array(c),
    sHv: new Float32Array(c),
  };
}

function updateWarmMax(st: SolverState): void {
  const c = st.grid.c, wm = st.warmMax;
  wm.fill(0);
  for (let m = 0; m < MONTHS; m++) {
    const tm = st.t[m]!;
    for (let i = 0; i < c; i++) {
      if (tm[i]! > wm[i]!) wm[i] = tm[i]!;
    }
  }
}

function cellAlbedo(st: SolverState, i: number, m: number, mu: number, red: number): number {
  const r = st.record;
  const cl = st.cloud[m]![i]!;
  const t = st.t[m]![i]!;
  const low = 1 - Math.min(mu, 1);
  const seaAlb = 0.05 + 0.10 * low * low;
  const iceAlb = iceAlbedo(red);
  const ns = snowAlbedo(red);

  const soilVal = st.soil[m]![i]!;
  const wood = r.life && r.hasWater ? smooth(0.25, 0.8, soilVal) * smooth(268, 280, st.warmMax[i]!) : 0;
  const bare = r.hasWater ? mix(0.33, 0.15, smooth(0.05, 0.6, soilVal)) : 0.25;
  const sn = st.snow[m]![i]!;
  const cover = sn / (sn + 12);
  let land = mix(bare, mix(ns, 0.30, wood), cover);
  if (st.ice[i]! > 20) land = Math.min(ns, 0.72);
  const frozen = r.hasWater ? shareBelow(t - 270.6, 2.2) : 0;
  const water = mix(seaAlb, iceAlb + 0.10 * (ns - iceAlb), frozen);
  const g = mix(land, water, st.sea[i]!);

  const gas = clamp(mix(0.095, 0.03, sat(red)) * (r.pressurePa / EARTH_PRESSURE_PA), 0, 0.65);
  const clear = gas + (1 - gas) * (1 - gas) * 0.92 * g;
  const white = 0.232 + 0.22 * low;
  return (1 - cl) * clear + cl * (white + (1 - white) * (1 - white) * 0.95 * g);
}

function blowMonth(st: SolverState, m: number, sl: Float32Array, hs: Float32Array): void {
  const g = st.grid, r = st.record, c = g.c;
  const u3 = st.wind3[m]!, uE = st.windE[m]!, uN = st.windN[m]!;
  const gu = st.gust[m]!, us = st.upslope[m]!, hvOut = st.heave[m]!;

  if (r.pressurePa < 1) {
    u3.fill(0); uE.fill(0); uN.fill(0); gu.fill(0); us.fill(0); hvOut.fill(0);
    return;
  }

  const om = r.sky.spinWay * spinRadS(r);
  const rho = Math.max(airDensityKgM3(r), 1e-6);
  const B = 90;
  const wideRounds = Math.max(1, Math.round(9 * (g.n / 32) * (g.n / 32)));
  const wide = g.wide(sl, wideRounds);

  const z = new Float32Array(B), w = new Float32Array(B);
  for (let i = 0; i < c; i++) {
    const dz = g.dir[3 * i + 2]!;
    const k = Math.min(B - 1, Math.max(0, Math.floor((dz + 1) * 0.5 * B)));
    const ar = g.area[i]!;
    z[k] = z[k]! + wide[i]! * ar;
    w[k] = w[k]! + ar;
  }
  for (let k = 0; k < B; k++) z[k] = z[k]! / Math.max(w[k]!, 1e-9);
  const zTmp = new Float32Array(B);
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

  let peak = -1e9;
  for (let k = 0; k < B; k++) if (z[k]! > peak) peak = z[k]!;

  const Q = 36;
  const mt0 = new Float32Array(Q), mt1 = new Float32Array(Q);
  const lon = g.lon;
  const invTau = 1 / TAU;
  for (let i = 0; i < c; i++) {
    const q = Math.min(Q - 1, Math.max(0, Math.floor((lon[i]! * invTau + 0.5) * Q)));
    const e = exp(clamp((wide[i]! - peak) * 0.9, -40, 20)) * g.area[i]!;
    mt0[q] = mt0[q]! + e;
    mt1[q] = mt1[q]! + e * g.lat[i]!;
  }
  const o0 = new Float32Array(Q), o1 = new Float32Array(Q);
  for (let s = 0; s < 8; s++) {
    o0.set(mt0); o1.set(mt1);
    for (let q = 0; q < Q; q++) {
      const qp = (q + 1) % Q, qm = (q + Q - 1) % Q;
      mt0[q] = 0.5 * o0[q]! + 0.25 * (o0[qp]! + o0[qm]!);
      mt1[q] = 0.5 * o1[q]! + 0.25 * (o1[qp]! + o1[qm]!);
    }
  }
  const itczQ = new Float32Array(Q);
  for (let q = 0; q < Q; q++) itczQ[q] = 0.5 * mt1[q]! / Math.max(mt0[q]!, 1e-20);

  // source: Hadley cell half-width scaling with spin (Kaspi & Showman 2015; photoreal/tools/objects/planet-climate)
  const spin = Math.abs(om) / EARTH_OMEGA_RADS;
  const half = clamp(30 * pow(Math.max(spin, 0.01), -0.4), 7, 85) * PI / 180;
  const swing = r.sky.locked;
  const warmContrast = peak - 0.5 * (z[0]! + z[B - 1]!);
  const strong = 600 * clamp(warmContrast / 45, 0.2, 1.8) * (r.pressurePa / EARTH_PRESSURE_PA);

  const belts = (lat: number, itczVal: number) => {
    if (swing) return 0;
    const x = (lat - itczVal) / half;
    const a = Math.abs(x);
    const damp = a < 1 ? 1 : exp(-0.35 * (a - 1));
    const edge = 1 - smooth(0.92, 1.0, Math.abs(lat) / HALF_PI);
    return -strong * cos(PI * Math.min(a, 12)) * damp * edge;
  };

  // source: Lindzen & Nigam 1987 thermal pressure anomaly over ~3 km boundary layer (photoreal/tools/objects/planet-climate)
  const kt = 130 * (r.pressurePa / EARTH_PRESSURE_PA) * Math.min(EARTH_GRAVITY_MS2 / Math.max(r.gravityMS2, 0.2), 2.0);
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
  const gradP = new Float32Array(3), gradT = new Float32Array(3), gradH = new Float32Array(3);
  const hv = st.sHv;
  const beta = 2 * Math.abs(om) * r1;
  const eastVec = g.eastVec, northVec = g.northVec;

  for (let i = 0; i < c; i++) {
    const dx = g.dir[3 * i]!, dy = g.dir[3 * i + 1]!, dz = g.dir[3 * i + 2]!;
    const f = 2 * om * dz;
    g.gradAt(p, i, gradP, 0);
    const eScale = -kk * r1 / rho;
    const ex = gradP[0]! * eScale, ey = gradP[1]! * eScale, ez = gradP[2]! * eScale;
    const cx = dy * ez - dz * ey, cy = dz * ex - dx * ez, cz = dx * ey - dy * ex;
    const fric = mix(3.0e-5, 1.8e-5, st.sea[i]!);
    const dn = 1 / (fric * fric + f * f);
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

    g.gradAt(hs, i, gradH, 0);
    const ghx = gradH[0]! * r1, ghy = gradH[1]! * r1, ghz = gradH[2]! * r1;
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

    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    const vCap = Math.min(24 / Math.max(sp, 1e-6), 1);
    vx *= vCap; vy *= vCap; vz *= vCap;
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
    hvOut.set(g.blur(hv, blurRounds));
  }
}

function waterMonth(
  st: SolverState,
  m: number,
  dt: number,
  vap: Float32Array,
  soil: Float32Array,
  snow: Float32Array,
  bud: WaterBudget,
  a2: number,
  hasSea: boolean,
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
    const net = Math.max(0.80 * s * (1 - al) - (38 + 55 * (1 - cl)), 0.06 * s);
    const tDen = Math.max(t - 35.85, 100);
    const eSlope = 4098 * 610.8 * exp(clamp(17.27 * (t - 273.15) / tDen, -20, 20)) / Math.max(tDen * tDen, 1e4);
    const e = 1.26 * eSlope / Math.max(eSlope + gam, 1e-6) * net / LATENT_VAPOUR_JKG * smooth(262, 276, t);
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

// source: Stommel 1948 wind-driven gyres + Welander 1959 thermocline scaling + coastal Ekman upwelling
function solveCurrents(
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

function spreadHeat(st: SolverState, sl: Float32Array, carry: Float32Array, dif: Float32Array): void {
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

function* runYears(st: SolverState, years: number, fresh: boolean): Generator<void, void> {
  const g = st.grid, r = st.record, c = g.c;
  const red = redness(r), a2 = r.radiusM * r.radiusM, lapse = r.lapseKM;
  const span = spanS(r), dt = span / MONTHS;
  const pScale = pressureOpticalScale(r.pressurePa);
  let hasSea = false;
  for (let i = 0; i < c; i++) if (st.sea[i]! > 0.5) { hasSea = true; break; }

  for (let m = 0; m < MONTHS; m++) {
    const sf = st.sunF[m]!, sm = st.sunMu[m]!, places = sunsOfMonth(r.sky, m);
    for (let i = 0; i < c; i++) {
      const [flux, mu] = monthlySun(r.sky, g.dir[3 * i]!, g.dir[3 * i + 2]!, places);
      sf[i] = flux; sm[i] = mu;
    }
  }
  yield;

  const dif = new Float32Array(4 * c), carry = new Float32Array(c);
  const airHold = r.pressurePa / Math.max(r.gravityMS2, 0.2) * r.heatCapacityJKgK;
  const hold = new Float32Array(c);
  for (let i = 0; i < c; i++) {
    hold[i] = airHold + mix(4.0e6, r.hasWater ? 4.1e6 * 60 : 4.0e6, st.sea[i]!);
  }

  const nil = new Float32Array(4 * c);
  const sl = fresh ? new Float32Array(c) : st.low.slice();
  if (fresh) {
    for (let i = 0; i < c; i++) {
      let sMean = 0;
      for (let m = 0; m < MONTHS; m++) sMean += st.sunF[m]![i]! / MONTHS;
      const eqT = Math.sqrt(Math.sqrt(Math.max(sMean * 0.72 / STEFAN_WM2K4, 1e6)));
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
        evalLostRadiation(st.greenhouse, pScale, sl[i]! - 0.4 * lapse * st.h[i]!);
        own[i] = _olrSlope * g.area[i]!;
        b[i] = (sAbs - _olrVal + _olrSlope * sl[i]!) * g.area[i]!;
      }
      spreadHeat(st, sl, carry, dif);
      st.tower.prepare(dif, nil, own);
      for (let rep = 0; rep < 3; rep++) {
        g.skewInto(sl, dif, sk);
        for (let i = 0; i < c; i++) b2[i] = b[i]! + sk[i]!;
        st.tower.run(b2, sl, 2);
      }
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]!, 40, 2000);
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
  let tame = 1, back = st.back;
  if (!fresh) solveCurrents(st, adv, cool, deep, sl, hasSea);

  const parch = fresh ? new Float32Array(c).fill(r.hasWater ? 0.4 : 1.0) : st.parch.slice();
  const nearRounds = Math.max(1, Math.round(12 * (g.n / 32) * (g.n / 32)));
  const nearWide = g.wide(st.sea, nearRounds);
  const near = new Float32Array(c);
  for (let i = 0; i < c; i++) near[i] = 0.05 + smooth(0.95, 0.4, nearWide[i]!);

  const hs = g.blur(st.h, Math.max(1, Math.round(2 * Math.max(1, g.n / 64))));
  const before = new Float32Array(c), low = new Float32Array(c);
  const left = new Float32Array(c), held = new Float32Array(c);

  for (let yr = 0; yr < years; yr++) {
    const last = yr + 1 === years;
    const snow0 = snow.slice(), soil0 = holdSoil.slice(), vap0 = vap.slice(), ground0 = st.ground.slice();
    const bud = emptyBudget();
    let gain = 0;
    left.fill(0); held.fill(0);
    spreadHeat(st, sl, carry, dif);

    for (let m = 0; m < MONTHS; m++) {
      const sf = st.sunF[m]!, sm = st.sunMu[m]!;
      for (let i = 0; i < c; i++) {
        const up = st.sea[i]!;
        const q = sf[i]! * (1 - cellAlbedo(st, i, m, sm[i]!, red));
        evalLostRadiation(st.greenhouse, pScale, sl[i]! - 0.4 * lapse * st.h[i]!);
        const l = _olrVal, k = _olrSlope;
        const frozen = r.hasWater ? up * shareBelow(sl[i]! - 270.6, 2.2) : 0;
        const hCap = mix(hold[i]!, airHold + 3.0e7, frozen) / dt;
        const w = tame * cool[i]! * (1 - frozen);
        const o4 = 4 * i;
        const carried = tame * (adv[o4]! + adv[o4 + 1]! + adv[o4 + 2]! + adv[o4 + 3]!);
        b[i] = (q - l + k * sl[i]! + hCap * sl[i]! + w * deep[i]! + back * up * sinkWeight(sl[i]!) * near[i]!) * g.area[i]!;
        own[i] = (k + hCap + w) * g.area[i]! + carried;
      }
      before.set(sl);
      let advUse = adv;
      if (tame < 1) {
        for (let k = 0; k < adv.length; k++) advScaled[k] = adv[k]! * tame;
        advUse = advScaled;
      }
      st.tower.prepare(dif, advUse, own);
      for (let rep = 0; rep < 2; rep++) {
        g.skewInto(sl, dif, sk);
        for (let i = 0; i < c; i++) b2[i] = b[i]! + sk[i]!;
        st.tower.run(b2, sl, 1);
      }
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]!, 40, 2000);

      const pm = (m + MONTHS - 1) % MONTHS;
      for (let i = 0; i < c; i++) {
        const land = 1 - st.sea[i]!;
        const hot = r.hasWater ? 9 * parch[i]! * smooth(120, 420, sf[i]!) : 0;
        const chill = r.hasWater ? 5 * smooth(5, 40, st.snow[pm]![i]!) * smooth(160, 20, sf[i]!) : 0;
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
          const fr = shareBelow(before[i]! - 270.6, 2.2);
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

      blowMonth(st, m, low, hs);
      waterMonth(st, m, dt, vap, holdSoil, snow, bud, a2, hasSea);

      for (let i = 0; i < c; i++) {
        const icy = r.hasWater ? st.sea[i]! * shareBelow(before[i]! - 270.6, 2.2) : 0;
        left[i] = left[i]! + (sl[i]! - before[i]!) * mix(hold[i]!, airHold + 3.0e7, icy) * g.area[i]! / span;
        evalLostRadiation(st.greenhouse, pScale, sl[i]!);
        held[i] = held[i]! + _olrSlope / MONTHS;
      }
      for (let i = 0; i < c; i++) {
        evalLostRadiation(st.greenhouse, pScale, sl[i]! - 0.4 * lapse * st.h[i]!);
        gain += g.area[i]! * (sf[i]! * (1 - cellAlbedo(st, i, m, sm[i]!, red)) - _olrVal);
      }
      yield;
    }

    const annScale = EARTH_YEAR_S / span;
    for (let i = 0; i < c; i++) {
      const gained = Math.min(snow[i]!, Math.max(0, snow[i]! - snow0[i]!));
      st.ice[i] = yr === 0 && fresh ? 0 : gained * annScale;
      if (snow[i]! > 300) {
        const excess = snow[i]! - 300;
        snow[i] = 300;
        bud.iceGrowth += excess * g.area[i]! * a2;
      }
    }

    let groundDiff = 0, airDiff = 0;
    for (let i = 0; i < c; i++) {
      const land = 1 - st.sea[i]!;
      const areaM2 = g.area[i]! * a2;
      groundDiff += ((holdSoil[i]! - soil0[i]!) + (st.ground[i]! - ground0[i]!)) * areaM2 * land + (snow[i]! - snow0[i]!) * areaM2;
      airDiff += (vap[i]! - vap0[i]!) * areaM2;
    }
    bud.groundChange = groundDiff;
    bud.airChange = airDiff;
    const kYr = EARTH_YEAR_S / span * 1e-15;
    bud.seaEvap *= kYr; bud.seaRain *= kYr; bud.landEvap *= kYr; bud.landRain *= kYr;
    bud.runoff *= kYr; bud.iceGrowth *= kYr; bud.groundChange *= kYr; bud.airChange *= kYr; bud.clipped *= kYr;
    st.bud = bud;
    st.balance = gain / MONTHS / (4 * PI);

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

    if (fresh && yr + 3 < years) {
      for (let i = 0; i < c; i++) {
        const o4 = 4 * i;
        own[i] = held[i]! * g.area[i]! + adv[o4]! + adv[o4 + 1]! + adv[o4 + 2]! + adv[o4 + 3]!;
      }
      const up = new Float32Array(c);
      st.tower.solve(dif, adv, own, left, up, 5);
      for (let i = 0; i < c; i++) sl[i] = clamp(sl[i]! + clamp(up[i]!, -12, 12) * 0.9, 40, 2000);
    }
    if (!last) {
      if ('meanSeaLevelK' in r.warmth) fitGreenhouse(st, sl, pScale, st.balance, r.warmth.meanSeaLevelK);
      updateWarmMax(st);
      solveCurrents(st, adv, cool, deep, sl, hasSea);
    }
  }

  st.low = sl;
  st.parch = parch;
  st.back = back;
  st.store = holdSoil;
}

const GREENHOUSE_MOST = 40;
const GREENHOUSE_HALVINGS = 24;

function fitGreenhouse(st: SolverState, sl: Float32Array, pScale: number, balanceWm2: number, meanSeaLevelK: number): void {
  const g = st.grid, lift = st.record.lapseKM * 0.4;
  let mean = 0;
  for (const month of st.slMonth) mean += g.mean(month) / MONTHS;
  const warmer = clamp(meanSeaLevelK - mean, -40, 40);
  const lost = (greenhouse: number, shiftK: number) => {
    let sum = 0;
    for (let i = 0; i < g.c; i++) {
      evalLostRadiation(greenhouse, pScale, sl[i]! + shiftK - lift * st.h[i]!);
      sum += _olrVal * g.area[i]!;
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
  for (let i = 0; i < g.c; i++) sl[i] = clamp(sl[i]! + warmer, 40, 2000);
}

function firstGreenhouse(record: ClimateRecord): number {
  if ('greenhouse' in record.warmth) return record.warmth.greenhouse;
  const flux = record.sky.suns.reduce((sum, sun) => sum + sun.fluxWm2, 0);
  return greenhouseFromWarmth(flux, record.warmth.meanSeaLevelK, record.pressurePa, record.hasWater);
}

function coarsen(src: Float32Array, n: number, landOnly?: Float32Array): Float32Array {
  const m = n >> 1, n2 = n * n, m2 = m * m;
  const out = new Float32Array(6 * m2), w = new Float32Array(6 * m2);
  for (let i = 0; i < src.length; i++) {
    const f = Math.floor(i / n2), rem = i - f * n2, y = Math.floor(rem / n), x = rem - y * n;
    const k = f * m2 + (y >> 1) * m + (x >> 1);
    const q = landOnly ? 1 - landOnly[i]! + 1e-6 : 1;
    out[k] = out[k]! + src[i]! * q;
    w[k] = w[k]! + q;
  }
  for (let i = 0; i < out.length; i++) out[i] = out[i]! / Math.max(w[i]!, 1e-12);
  return out;
}

function finalize(st: SolverState): ClimateSolution {
  const g = st.grid, c = g.c;
  const meanTempK = new Float32Array(c);
  const meanSeaLevelK = new Float32Array(c);
  const warmestMonthK = new Float32Array(c).fill(-1e9);
  const coldestMonthK = new Float32Array(c).fill(1e9);
  const annualRainMYr = new Float32Array(c);
  const annualPetMYr = new Float32Array(c);
  const annualRunoffMYr = new Float32Array(c);
  const meanWindEastMS = new Float32Array(c);
  const meanWindNorthMS = new Float32Array(c);
  const meanHumidity = new Float32Array(c);
  const meanCloud = new Float32Array(c);
  const meanHeaps = new Float32Array(c);
  const meanDecks = new Float32Array(c);
  const meanHigh = new Float32Array(c);
  const minSnow = new Float32Array(c).fill(1e9);

  const mYrFactor = EARTH_YEAR_S * 1e-3 / MONTHS;
  for (let m = 0; m < MONTHS; m++) {
    const tm = st.t[m]!, slm = st.slMonth[m]!, rm = st.rain[m]!, pm = st.pet[m]!;
    const em = st.windE[m]!, nm = st.windN[m]!, hm = st.hum[m]!, cm = st.cloud[m]!;
    const hp = st.heaps[m]!, dk = st.decks[m]!, hi = st.high[m]!, sn = st.snow[m]!;
    for (let i = 0; i < c; i++) {
      const ti = tm[i]!;
      meanTempK[i] = meanTempK[i]! + ti / MONTHS;
      meanSeaLevelK[i] = meanSeaLevelK[i]! + slm[i]! / MONTHS;
      if (ti > warmestMonthK[i]!) warmestMonthK[i] = ti;
      if (ti < coldestMonthK[i]!) coldestMonthK[i] = ti;
      annualRainMYr[i] = annualRainMYr[i]! + rm[i]! * mYrFactor;
      annualPetMYr[i] = annualPetMYr[i]! + pm[i]! * mYrFactor;
      annualRunoffMYr[i] = annualRunoffMYr[i]! + st.run[m]![i]! * mYrFactor;
      meanWindEastMS[i] = meanWindEastMS[i]! + em[i]! / MONTHS;
      meanWindNorthMS[i] = meanWindNorthMS[i]! + nm[i]! / MONTHS;
      meanHumidity[i] = meanHumidity[i]! + hm[i]! / MONTHS;
      meanCloud[i] = meanCloud[i]! + cm[i]! / MONTHS;
      meanHeaps[i] = meanHeaps[i]! + hp[i]! / MONTHS;
      meanDecks[i] = meanDecks[i]! + dk[i]! / MONTHS;
      meanHigh[i] = meanHigh[i]! + hi[i]! / MONTHS;
      if (sn[i]! < minSnow[i]!) minSnow[i] = sn[i]!;
    }
  }

  const currentWarmingK = new Float32Array(c);
  if (st.record.hasWater && !st.record.sky.locked) {
    const B = 45;
    const zSum = new Float32Array(B), zW = new Float32Array(B);
    for (let i = 0; i < c; i++) {
      if (st.sea[i]! <= 0.5) continue;
      const k = Math.min(B - 1, Math.max(0, Math.floor((g.dir[3 * i + 2]! + 1) * 0.5 * B)));
      zSum[k] = zSum[k]! + meanSeaLevelK[i]! * g.area[i]!;
      zW[k] = zW[k]! + g.area[i]!;
    }
    for (let k = 0; k < B; k++) zSum[k] = zW[k]! > 0 ? zSum[k]! / zW[k]! : 0;
    for (let i = 0; i < c; i++) {
      if (st.sea[i]! <= 0.5) continue;
      const k = Math.min(B - 1, Math.max(0, Math.floor((g.dir[3 * i + 2]! + 1) * 0.5 * B)));
      currentWarmingK[i] = clamp(meanSeaLevelK[i]! - zSum[k]!, -12, 12);
    }
  }

  const glacierIce = new Float32Array(c);
  if (st.record.hasWater) {
    for (let i = 0; i < c; i++) {
      if (st.sea[i]! > 0.5) continue;
      const persisted = smooth(25, 110, minSnow[i]!);
      const balance = smooth(5, 40, st.ice[i]!);
      const cold = smooth(276, 269, meanTempK[i]!);
      glacierIce[i] = sat(Math.max(persisted, balance) * cold);
    }
  }

  return {
    record: st.record,
    greenhouse: st.greenhouse,
    cellsAFace: g.n,
    heightM: st.h,
    seaDepthM: st.depth,
    seaMask: st.sea,
    tempK: st.t,
    seaLevelK: st.slMonth,
    rainKgM2S: st.rain,
    evapKgM2S: st.evap,
    petKgM2S: st.pet,
    runoffKgM2S: st.run,
    vapourKgM2: st.vap,
    snowKgM2: st.snow,
    soilWet: st.soil,
    cloud: st.cloud,
    heaps: st.heaps,
    decks: st.decks,
    high: st.high,
    humidity: st.hum,
    snowShare: st.flake,
    seaIce: st.seaIce,
    windEastMS: st.windE,
    windNorthMS: st.windN,
    gust: st.gust,
    upslopeMS: st.upslope,
    heaveMmS: st.heave,
    sunWm2: st.sunF,
    meanTempK,
    meanSeaLevelK,
    warmestMonthK,
    coldestMonthK,
    annualRainMYr,
    annualPetMYr,
    annualRunoffMYr,
    meanWindEastMS,
    meanWindNorthMS,
    meanHumidity,
    meanCloud,
    meanHeaps,
    meanDecks,
    meanHigh,
    currentWarmingK,
    currentVelMS: st.cur,
    upwellingMS: st.rise,
    iceGrowthKgM2Yr: st.ice,
    glacierIce,
    radiationBalanceWm2: st.balance,
    budget: st.bud,
  };
}

export function* solveClimateSteps(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: SolveOptions = {},
): Generator<void, ClimateSolution> {
  const n = options.n ?? 16;
  const g = gridOf(n);
  const c = g.c;
  const h = new Float32Array(c);
  const depth = new Float32Array(c);
  const sea = new Float32Array(c);

  for (let i = 0; i < c; i++) {
    const z = elevationM([g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!]);
    if (record.hasWater && z <= 0) {
      h[i] = 0;
      depth[i] = -z;
      sea[i] = 1;
    } else {
      h[i] = Math.max(0, z);
      depth[i] = 0;
      sea[i] = 0;
    }
  }
  yield;

  if (n >= 16 && (n & 1) === 0) {
    const m = n >> 1;
    const s2 = coarsen(sea, n);
    for (let i = 0; i < s2.length; i++) s2[i] = s2[i]! > 0.5 ? 1 : 0;
    const h2 = coarsen(h, n, sea);
    for (let i = 0; i < h2.length; i++) h2[i] = h2[i]! * (1 - s2[i]!);
    const d2 = coarsen(depth, n);
    const coarse = makeState(record, firstGreenhouse(record), m, h2, d2, s2);
    yield* runYears(coarse, options.coarseYears ?? 4, true);

    const fine = makeState(record, coarse.greenhouse, n, h, depth, sea);
    const cg = coarse.grid, lapse = record.lapseKM;
    const upsample = (src: Float32Array, dst: Float32Array) => {
      for (let i = 0; i < c; i++) dst[i] = cg.read(src, g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!);
    };
    const coarseH = new Float32Array(c);
    upsample(coarse.h, coarseH);

    for (let mo = 0; mo < MONTHS; mo++) {
      upsample(coarse.t[mo]!, fine.t[mo]!);
      for (let i = 0; i < c; i++) fine.t[mo]![i] = Math.max(40, fine.t[mo]![i]! + lapse * (coarseH[i]! - fine.h[i]!));
      upsample(coarse.snow[mo]!, fine.snow[mo]!);
      upsample(coarse.soil[mo]!, fine.soil[mo]!);
      upsample(coarse.cloud[mo]!, fine.cloud[mo]!);
      upsample(coarse.vap[mo]!, fine.vap[mo]!);
      upsample(coarse.gust[mo]!, fine.gust[mo]!);
      upsample(coarse.rain[mo]!, fine.rain[mo]!);
      const cw = coarse.wind3[mo]!, fw = fine.wind3[mo]!;
      const idx = new Int32Array(4), wt = new Float32Array(4);
      for (let i = 0; i < c; i++) {
        cg.four(g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!, idx, wt);
        let vx = 0, vy = 0, vz = 0;
        for (let q = 0; q < 4; q++) {
          const k = idx[q]!, wq = wt[q]!;
          vx += cw[3 * k]! * wq; vy += cw[3 * k + 1]! * wq; vz += cw[3 * k + 2]! * wq;
        }
        fw[3 * i] = vx; fw[3 * i + 1] = vy; fw[3 * i + 2] = vz;
      }
    }
    upsample(coarse.low, fine.low);
    upsample(coarse.parch, fine.parch);
    upsample(coarse.ground, fine.ground);
    upsample(coarse.store, fine.store);
    upsample(coarse.ice, fine.ice);
    fine.back = coarse.back;
    yield;

    yield* runYears(fine, options.fineYears ?? 2, false);
    return finalize(fine);
  }

  const state = makeState(record, firstGreenhouse(record), n, h, depth, sea);
  yield* runYears(state, options.coarseYears ?? 5, true);
  return finalize(state);
}

export function solveClimate(
  record: ClimateRecord,
  elevationM: (dir: Vector3) => number,
  options: SolveOptions = {},
): ClimateSolution {
  const gen = solveClimateSteps(record, elevationM, options);
  for (;;) {
    const step = gen.next();
    if (step.done) return step.value;
  }
}
