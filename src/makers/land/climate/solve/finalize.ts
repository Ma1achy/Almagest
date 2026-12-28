import { EARTH_YEAR_S, clamp, sat, smooth } from '../math';
import { MONTHS, type ClimateSolution, type SolverState } from './state';

export function finalize(st: SolverState): ClimateSolution {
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
