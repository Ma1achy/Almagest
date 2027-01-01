import { describe, expect, it } from 'vitest';
import { MONTHS, buildWorldClimate, buildWorldClimateSteps, gridOf, monthlySun, sampleClimateAt, sampleClimateMonth, sampleClimateMonths, sunsOfMonth, type WorldClimate } from '../../../../../src/makers/land/climate';
import { EARTH_YEAR_S, atan2, dot3, len3, unit3 } from '../../../../../src/universe/systems/air/climate/math';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { filmMoment, moment, steps } from '../../../../../src/universe/time/clock';
import { CLIMATE_SIDE, broad, eastOf, finerClimate, globe, large, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS, landOf } from '../../../../../src/makers/land/planet-sites/living/record';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import type { Cell } from '../../../../../src/engine/run/things/kind';
import { add, cross, scale, unit } from '../../../../../src/makers/land/terrain/noise';
import { gridReads } from '../../../engine/render/volume/grid-reads';
import { CLIMATES } from '../../../makers/land/climate/worlds';
import { climateAtDate } from '../../../../../src/session/world-fields/climate/face';
import { climateOverDryGround } from '../../../../../src/kinds/land/planet/living/air/weather-climate';

const gridIn = (c: WorldClimate) => gridOf(c.solution.cellsAFace);

it('gives the climate of each month at the requested elevation', () => {
  const climate = buildWorldClimate(CLIMATES.terra, () => 0, { n: 8 });
  const groundM = () => 0;
  const face = climateAtDate(climate, climateOverDryGround(climate, groundM), groundM, 0n);
  const direction: Vector3 = [1, 0, 0];
  const spot = { direction, cellM: 40, heightM: 1900 };
  expect(face.yearAt(spot)).toEqual({
    ok: true,
    value: Array.from({ length: MONTHS }, (_, month) => sampleClimateMonth(climate, direction, spot.heightM, month)),
  });
  expect(face.yearAt({ ...spot, cellM: 0 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

function hills(d: Vector3): number {
  const lon = atan2(d[1], d[0]);
  if (Math.abs(lon) >= 0.7 || Math.abs(d[2]) >= 0.9) return -3000;
  const ridge = Math.exp(-(((lon + 0.35) / 0.06) ** 2));
  return 200 + 3200 * ridge;
}

describe('cubed-sphere grid and multigrid foundations', () => {
  it('closes the unit sphere with exact mutual edge symmetry and seam-free gradients', () => {
    const g = gridOf(32);
    let areaSum = 0;
    for (let i = 0; i < g.c; i++) areaSum += g.area[i]!;
    expect(Math.abs(areaSum / (4 * Math.PI) - 1)).toBeLessThan(1e-5);

    for (let i = 0; i < g.c; i++) {
      for (let q = 0; q < 4; q++) {
        const j = g.nb[4 * i + q]!;
        const p = g.back(i, j);
        expect(g.el[4 * i + q]).toBe(g.el[4 * j + p]);
        expect(g.geo[4 * i + q]).toBe(g.geo[4 * j + p]);
        expect(g.nrm[12 * i + 3 * q]).toBe(-g.nrm[12 * j + 3 * p]!);
      }
    }

    const k = unit3([0.3, -0.5, 0.8]);
    const plane = new Float32Array(g.c);
    for (let i = 0; i < g.c; i++) {
      plane[i] = g.dir[3 * i]! * k[0] + g.dir[3 * i + 1]! * k[1] + g.dir[3 * i + 2]! * k[2];
    }
    const grad = new Float32Array(3);
    for (let i = 0; i < g.c; i++) {
      const d: Vector3 = [g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!];
      const dk = dot3(d, k);
      const exact: Vector3 = [k[0] - d[0] * dk, k[1] - d[1] * dk, k[2] - d[2] * dk];
      g.gradAt(plane, i, grad, 0);
      expect(len3([grad[0]! - exact[0], grad[1]! - exact[1], grad[2]! - exact[2]])).toBeLessThan(0.03);
    }
  });
});

describe('seasonal climate solver physics and conservation', () => {
  it('conserves global water and river water budgets and routes rivers strictly downhill', () => {
    const climate = buildWorldClimate(CLIMATES.terra, hills, { n: 24, riverN: 48 });
    const b = climate.solution.budget;
    const up = b.seaEvap + b.landEvap;
    const down = b.seaRain + b.landRain;
    expect(down).toBeGreaterThan(0);
    expect(Math.abs((up - down - b.airChange) / down)).toBeLessThan(1e-5);
    const landResidual = b.landRain - b.landEvap - b.runoff - b.groundChange - b.iceGrowth;
    expect(Math.abs(landResidual / Math.max(b.landRain, 1e-6))).toBeLessThan(0.02);

    const rb = climate.rivers.budget;
    expect(rb.given).toBeGreaterThan(0);
    expect(Math.abs((rb.given - rb.toSea - rb.lakes) / rb.given)).toBeLessThan(1e-4);

    const { to, waterLevelM, heightM } = climate.rivers;
    for (let i = 0; i < to.length; i++) {
      const j = to[i]!;
      if (heightM[i]! > 0 && j !== i) {
        expect(waterLevelM[j]!).toBeLessThanOrEqual(waterLevelM[i]! + 1e-3);
      }
    }
  });

  it('produces opposite-phase seasons, rain shadows, and seam-free all-sea temperatures', () => {
    const allSea = buildWorldClimate(CLIMATES.terra, () => -4000, { n: 24 });
    let midSum = 0, midN = 0, edgeSum = 0, edgeN = 0;
    const g = gridIn(allSea);
    for (let i = 0; i < g.c; i++) {
      const dz = g.dir[3 * i + 2]!;
      if (Math.abs(dz - 0.5) > 0.04) continue;
      const lonDeg = ((atan2(g.dir[3 * i + 1]!, g.dir[3 * i]!) * 180 / Math.PI) % 90 + 90) % 90;
      const t = allSea.solution.meanTempK[i]!;
      if (Math.abs(lonDeg - 45) < 10) { midSum += t; midN++; }
      else if (lonDeg < 14 || lonDeg > 76) { edgeSum += t; edgeN++; }
    }
    expect(midN).toBeGreaterThan(0);
    expect(edgeN).toBeGreaterThan(0);
    expect(Math.abs(midSum / midN - edgeSum / edgeN)).toBeLessThan(0.5);

    const landWorld = buildWorldClimate(CLIMATES.terra, hills, { n: 32 });
    const northMid: Vector3 = [Math.cos(45 * Math.PI / 180), 0, Math.sin(45 * Math.PI / 180)];
    const southMid: Vector3 = [Math.cos(-45 * Math.PI / 180), 0, Math.sin(-45 * Math.PI / 180)];
    const nSummer = sampleClimateMonth(landWorld, northMid, 200, 4).monthKelvin;
    const nWinter = sampleClimateMonth(landWorld, northMid, 200, 10).monthKelvin;
    const sSummer = sampleClimateMonth(landWorld, southMid, 200, 10).monthKelvin;
    const sWinter = sampleClimateMonth(landWorld, southMid, 200, 4).monthKelvin;
    expect(nSummer - nWinter).toBeGreaterThan(8);
    expect(sSummer - sWinter).toBeGreaterThan(8);

    let wSum = 0, wN = 0, lSum = 0, lN = 0;
    const lg = gridIn(landWorld);
    for (let i = 0; i < lg.c; i++) {
      const dz = lg.dir[3 * i + 2]!;
      if (Math.abs(dz - 0.68) > 0.08) continue;
      const lon = atan2(lg.dir[3 * i + 1]!, lg.dir[3 * i]!);
      const r = landWorld.solution.annualRainMYr[i]!;
      if (lon > -0.52 && lon < -0.36) { wSum += r; wN++; }
      else if (lon > -0.26 && lon < -0.02) { lSum += r; lN++; }
    }
    expect(wN).toBeGreaterThan(0);
    expect(lN).toBeGreaterThan(0);
    expect(wSum / wN).toBeGreaterThan(1.4 * (lSum / lN));
  });

  it('handles ice ages, locked worlds, two suns, thin air, thick air, and long years', () => {
    const terra = buildWorldClimate(CLIMATES.terra, hills, { n: 24 });
    const iceAge = buildWorldClimate(CLIMATES.terraIce, hills, { n: 24 });
    const meanT = (c: typeof terra) => gridIn(c).mean(c.solution.meanTempK);
    const meanIce = (c: typeof terra) => gridIn(c).mean(c.solution.glacierIce);
    expect(meanT(iceAge)).toBeLessThan(meanT(terra) - 2);
    expect(meanIce(iceAge)).toBeGreaterThanOrEqual(meanIce(terra));

    const eyeball = buildWorldClimate(CLIMATES.eyeball, () => -4000, { n: 24 });
    const day = sampleClimateMonth(eyeball, [1, 0, 0], 0, 0);
    const night = sampleClimateMonth(eyeball, [-1, 0, 0], 0, 0);
    expect(day.monthKelvin).toBeGreaterThan(280);
    expect(night.monthKelvin).toBeLessThan(262);
    expect(day.rainMmDay).toBeGreaterThan(5 * night.rainMmDay);

    const { sky } = CLIMATES.twins, noCompanion = { ...sky, suns: sky.suns.filter(x => !x.companion) };
    const poleIn = (month: number, of: typeof sky) => monthlySun(of, 0, 1, sunsOfMonth(of, month))[0];
    const added = [3, 9].map(m => poleIn(m, sky) - poleIn(m, noCompanion));
    expect(added[0]).toBeGreaterThan(50);
    expect(added[1]).toBeCloseTo(added[0]!, 6);
    const twins = buildWorldClimate(CLIMATES.twins, hills, { n: 24 });
    expect(meanT(twins)).toBeGreaterThan(240);
    expect(meanT(twins)).toBeLessThan(330);

    const thin = buildWorldClimate(CLIMATES.thinAir, d => Math.max(0, hills(d) + 3000), { n: 24 });
    const eq: Vector3 = [1, 0, 0];
    let thinMin = Infinity, thinMax = -Infinity;
    for (let h = 0; h < 24; h++) {
      const s = sampleClimateAt(thin, eq, 1000, steps(h * 3600));
      expect(Number.isFinite(s.kelvin)).toBe(true);
      expect(s.rainMmDay).toBe(0);
      thinMin = Math.min(thinMin, s.kelvin);
      thinMax = Math.max(thinMax, s.kelvin);
    }
    expect(thinMax - thinMin).toBeGreaterThan(15);

    const thick = buildWorldClimate(CLIMATES.thickAir, hills, { n: 24 });
    let thickMin = Infinity, thickMax = -Infinity;
    for (let h = 0; h < 24; h++) {
      const s = sampleClimateAt(thick, eq, 300, steps(h * (CLIMATES.thickAir.sky.spinS / 24)));
      expect(Number.isFinite(s.kelvin)).toBe(true);
      thickMin = Math.min(thickMin, s.kelvin);
      thickMax = Math.max(thickMax, s.kelvin);
    }
    expect(thickMax - thickMin).toBeLessThan(thinMax - thinMin);

    const longYr = buildWorldClimate(CLIMATES.longYear, hills, { n: 24 });
    const lb = longYr.solution.budget;
    const lDown = lb.seaRain + lb.landRain;
    expect(lDown).toBeGreaterThan(0);
    expect(Math.abs((lb.seaEvap + lb.landEvap - lDown - lb.airChange) / lDown)).toBeLessThan(1e-5);
  });

  it('is bit-for-bit identical across jumped moments, reverse order, and frame rates, with zero-mean diurnal cycle', () => {
    const climate = buildWorldClimate(CLIMATES.terra, hills, { n: 24 });
    const dir = unit3([0.7, 0.3, 0.65]);
    const farStart = moment(steps(EARTH_YEAR_S) * 1_000_000_000n);

    const m30 = filmMoment(farStart, 300, 1 / 30);
    const m240 = filmMoment(farStart, 2400, 1 / 240);
    expect(m30).toBe(m240);
    const a = sampleClimateAt(climate, dir, 400, m30);
    const b = sampleClimateAt(climate, dir, 400, m240);
    expect(a).toEqual(b);

    const times = Array.from({ length: 12 }, (_, k) => moment(farStart + steps(k * EARTH_YEAR_S / 12 + k * 5400)));
    const forward = times.map(t => sampleClimateAt(climate, dir, 400, t));
    const reverse = [...times].reverse().map(t => sampleClimateAt(climate, dir, 400, t)).reverse();
    expect(reverse).toEqual(forward);

    const dayStart = moment(steps(EARTH_YEAR_S * 0.35));
    let sumK = 0, sumMonthK = 0;
    for (let h = 0; h < 24; h++) {
      const s = sampleClimateAt(climate, dir, 400, moment(dayStart + steps(h * 86164 / 24)));
      sumK += s.kelvin / 24;
      sumMonthK += s.monthKelvin / 24;
    }
    expect(Math.abs(sumK - sumMonthK)).toBeLessThan(0.05);

    const months = sampleClimateMonths(climate, dir, 400);
    expect(months).toHaveLength(MONTHS);
    const temps = months.map(m => m.kelvin);
    expect(Math.max(...temps) - Math.min(...temps)).toBeGreaterThan(5);
  });

  it('samples each height once and looks up just the surrounding cells and months', () => {
    let heights = 0;
    const gen = buildWorldClimateSteps(CLIMATES.terra, d => { heights++; return hills(d); });
    let yields = 0;
    let climate;
    for (;;) {
      const step = gen.next();
      if (step.done) { climate = step.value; break; }
      yields++;
    }
    expect(heights).toBe(gridIn(climate).c);
    expect(yields).toBeGreaterThan(30);
    // source: solveClimateSteps runs four coarse and two fine years, and up to three further ones for a world that is not yet in balance, with seven setup and river yields.
    expect(yields).toBeLessThanOrEqual(9 * MONTHS + 7);

    const dirs: Vector3[] = Array.from({ length: 500 }, (_, i) => {
      const z = 1 - (2 * i + 1) / 500, ang = i * 2.399963, r = Math.sqrt(1 - z * z);
      return [r * Math.cos(ang), r * Math.sin(ang), z];
    });
    const tNow = steps(12345678);
    const cells = gridReads(), months = gridReads(), { solution } = climate;
    const measured = { ...climate, solution: { ...solution, heightM: cells.count(solution.heightM), tempK: solution.tempK.map(months.count) } };
    for (const d of dirs) sampleClimateAt(measured, d, 200, tNow);
    expect(cells.reads).toBe(4 * dirs.length);
    expect(months.reads).toBe(2 * 4 * dirs.length);
  });

  it("keeps the warmth of the planet's record, and rains more before a range than behind it", () => {
    const P = WORLDS.wet, R = 6.2e6;
    const g = globe(P, R);
    let globeT = 0, globeR = 0;
    const NS = 1000;
    for (let i = 0; i < NS; i++) {
      const z = 1 - (2 * i + 1) / NS, ang = i * 2.399963, r = Math.sqrt(1 - z * z);
      const d: Vector3 = [r * Math.cos(ang), r * Math.sin(ang), z];
      globeT += readAt(g.warmth, CLIMATE_SIDE, d) / NS;
      globeR += readAt(g.rain, CLIMATE_SIDE, d) / NS;
    }
    expect(Math.abs(globeT - P.warmth)).toBeLessThan(1);
    expect(globeR).toBeGreaterThan(0.4);
    expect(globeR).toBeLessThan(2.5);

    const high = (d: Vector3) => Math.max(broad(large(P, d), g.shore, P), 0);
    const faceR: number[] = [], leeR: number[] = [], faceC: number[] = [], leeC: number[] = [];
    for (let i = 0; i < 6000; i++) {
      const z = 0.8 * (1 - (2 * i + 1) / 6000), a = 2.399963 * i, r = Math.sqrt(1 - z * z), d: Vector3 = [r * Math.cos(a), r * Math.sin(a), z];
      if (high(d) < 200) continue;
      const e = readAt(g.east, CLIMATE_SIDE, d), v = readAt(g.north, CLIMATE_SIDE, d), E = eastOf(d), M = cross(d, E);
      const up = high(d) - high(unit(add(d, add(scale(E, -0.0069 * e), scale(M, -0.0069 * v)))));
      if (up > 700) { faceR.push(readAt(g.rain, CLIMATE_SIDE, d)); faceC.push(readAt(g.heaps, CLIMATE_SIDE, d) + readAt(g.decks, CLIMATE_SIDE, d)); }
      else if (up < -700) { leeR.push(readAt(g.rain, CLIMATE_SIDE, d)); leeC.push(readAt(g.heaps, CLIMATE_SIDE, d) + readAt(g.decks, CLIMATE_SIDE, d)); }
    }
    const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    expect(Math.min(faceR.length, leeR.length)).toBeGreaterThan(40);
    expect(avg(faceR)).toBeGreaterThan(1.5 * avg(leeR));
    expect(avg(faceC)).toBeGreaterThan(1.2 * avg(leeC));
  });

  it('enforces mutual consistency: deserts are dry, ice is cold, rainforests are warm and wet', () => {
    const worlds = [
      buildWorldClimate(CLIMATES.terra, hills, { n: 16 }),
      buildWorldClimate(CLIMATES.winter, hills, { n: 16 }),
      buildWorldClimate(CLIMATES.dune, d => hills(d) + 1500, { n: 16 }),
    ];
    let seenIce = 0, seenDesert = 0, seenForest = 0;
    for (const c of worlds) {
      const g = gridIn(c);
      for (let i = 0; i < g.c; i += 3) {
        const d: Vector3 = [g.dir[3 * i]!, g.dir[3 * i + 1]!, g.dir[3 * i + 2]!];
        const elev = c.solution.seaMask[i]! > 0.5 ? -c.solution.seaDepthM[i]! : c.solution.heightM[i]!;
        const s = sampleClimateMonth(c, d, elev, 4);
        if (s.zoneName === 'Ice') {
          seenIce++;
          expect(Math.min(s.annualMeanKelvin, s.warmestMonthKelvin)).toBeLessThan(276.5);
        }
        if (s.glacierIce > 0.5) {
          expect(s.annualMeanKelvin).toBeLessThan(276.5);
        }
        if (s.seaIce > 0.5) {
          expect(s.seaLevelKelvin).toBeLessThan(274.5);
        }
        if (s.zoneName === 'Hot desert' || s.zoneName === 'Cold desert') {
          seenDesert++;
          expect(s.dryness > 2.5 || s.annualRainMYr < 0.25).toBe(true);
        }
        if (s.zoneName === 'Tropical rainforest') {
          seenForest++;
          expect(s.annualMeanKelvin).toBeGreaterThanOrEqual(291);
          expect(s.dryness).toBeLessThanOrEqual(0.85);
        }
        if (s.zoneName === 'Temperate forest' || s.zoneName === 'Boreal forest') seenForest++;
      }
    }
    expect(seenIce).toBeGreaterThan(0);
    expect(seenDesert).toBeGreaterThan(0);
    expect(seenForest).toBeGreaterThan(0);
  });

  it('supplies 12 distinct seasonal months with wind to near ground fields instead of one mean', () => {
    const land = landOf(WORLDS.wet)!;
    const cell = { frame: 'world', at: [4, 2, 2], level: 2 } as unknown as Cell;
    const ground = groundOfCell(land, 6.2e6, cell);
    const f = fieldsWith([], ground);
    const dir = unit3([0.5, 0.3, 0.8]);
    const year = f.at('climate', { body: 'world', radiusM: 6.2e6, dir });
    expect(year).toHaveLength(12);
    const { globe: g } = worldFor(land, 6.2e6).living!, maps = finerClimate(g, dir);
    expect(year.reduce((n, m) => n + m.rainMm, 0) / 12).toBeCloseTo(maps.annualRainMYr * 1000 / 365.25, 5);
    const temps = year.map(m => m.kelvin);
    expect(Math.max(...temps) - Math.min(...temps)).toBeGreaterThan(3);
    const maxWind = Math.max(...year.map(m => Math.hypot(...m.wind)));
    expect(maxWind).toBeGreaterThan(0.5);
  });

  it('is plain data: a map sent to another thread answers as here', () => {
    const g = globe(WORLDS.wet, 6.2e6), sent = structuredClone(g), dir = unit3([0.2, 0.7, 0.4]);
    expect(sampleClimateMonths(sent.seasonal, dir, 300, finerClimate(sent, dir))).toEqual(sampleClimateMonths(g.seasonal, dir, 300, finerClimate(g, dir)));
  });
});

it('does not wet the soil of a dry shore with its sea', () => {
  const coast = (d: Vector3) => d[0] > 0 ? 300 : -3000, c = buildWorldClimate({ ...CLIMATES.terra }, coast), grid = gridOf(c.solution.cellsAFace);
  let seen = 0;
  for (let k = 0; k < 400; k++) {
    const z = 1 - (2 * k + 1) / 400, r = Math.sqrt(1 - z * z), d: Vector3 = [0.02 * r, k % 2 ? r : -r, z], l = Math.hypot(...d), at: Vector3 = [d[0] / l, d[1] / l, d[2] / l];
    const idx = new Int32Array(4), w = new Float32Array(4);
    grid.four(...at, idx, w);
    const land = [0, 1, 2, 3].filter(i => c.solution.seaMask[idx[i]!]! < 1 && w[i]! > 0);
    if (!land.length || land.length === 4) continue;
    seen++;
    expect(sampleClimateMonth(c, at, 300, 0).soilWetness).toBeLessThanOrEqual(Math.max(...land.map(i => c.solution.soilWet[0]![idx[i]!]!)) + 1e-6);
  }
  expect(seen).toBeGreaterThan(20);
});
