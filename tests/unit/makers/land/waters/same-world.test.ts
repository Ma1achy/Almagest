import { describe, expect, it } from 'vitest';
import { CELLS, direction, faceOf, levelForCellM, nodeAt, texelM } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import { broadGroundM } from '../../../../../src/kinds/land/planet/living/ground/broad';
import { CLIMATE_SIDE, broad, large, lapse, readAt } from '../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { globeOf, livingSheet } from '../../../../../src/makers/land/planet-sites/living/ground/relief';
import { watersWorldOf } from '../../../../../src/kinds/land/planet/living/sea/waters-of';
import { add, scale, unit } from '../../../../../src/makers/land/terrain/noise';
import { waterBalance } from '../../../../../src/makers/land/waters/balance';
import { openWaters, type WatersWorld } from '../../../../../src/makers/land/waters/face';
import { bentPlaceM } from '../../../../../src/makers/land/waters/rivers/inland';
import { crustCause } from '../../../../../src/makers/land/planet-sites/living/crust';

const radiusM = 6.2e6;
const planet = WORLDS.wet;
const globe = globeOf(planet, radiusM);
const world = watersWorldOf({ planet, globe, radiusM });

function face(w: WatersWorld) {
  const opened = openWaters(w);
  if (!opened.ok) throw new Error(opened.error.kind);
  return (dir: Vector3, footprintM = 1) => {
    const told = opened.value.at({ dir, footprintM }, 0n);
    if (!told.ok) throw new Error(told.error.kind);
    return told.value;
  };
}

const spread = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => {
  const z = 1 - (2 * i + 1) / n, r = Math.sqrt(1 - z * z), a = i * 2.399963229728653;
  return [r * Math.cos(a), r * Math.sin(a), z];
});

function windingOnto(on: Vector3, texelM: number): Vector3 {
  let at = on;
  for (let i = 0; i < 40; i++) {
    const bent = bentPlaceM(scale(at, radiusM), texelM, radiusM, world.seed);
    at = unit(add(at, scale(add(on, scale(bent, -1 / radiusM)), 0.5)));
  }
  return at;
}

describe('water comes from the ground, crust and climate that the world has', () => {
  it('reads the floor of the sea and the coast from the ground the pages are made from', () => {
    const at = face(world);
    for (const dir of spread(24)) {
      const told = at(dir, 5000);
      if (told.bodyKind === 'sea') expect(told.bedHeightM).toBeCloseTo(broadGroundM(planet, globe, dir, levelForCellM(radiusM, 5000)), 6);
      expect(world.bedHeightM(dir)).toBe(broadGroundM(planet, globe, dir));
    }
    for (const level of [5, 9]) {
      const cellM = texelM(radiusM, level), half = radiusM / cellM;
      let sea = 0, land = 0;
      for (const sample of spread(24)) {
        const { face: side, u, v } = faceOf(sample);
        const x = Math.round((u + 1) * half), y = Math.round((v + 1) * half);
        const x0 = Math.floor(x / CELLS) * CELLS, y0 = Math.floor(y / CELLS) * CELLS;
        const page = livingSheet({ planet, globe, radiusM }, side, level, x0, y0, 1 + CELLS, 1 + CELLS);
        const dir = direction(side, nodeAt(level, x), nodeAt(level, y));
        const heightM = page.h[(y - y0) * page.nx + x - x0]!;
        expect(world.bedHeightM(dir, cellM)).toBeCloseTo(heightM, 6);
        if (heightM < -50) {
          const told = at(dir, cellM);
          expect(told.bodyKind).toBe('sea');
          expect(told.bedHeightM).toBeCloseTo(heightM, 6);
          sea++;
        }
        if (heightM > 0) land++;
      }
      expect(sea).toBeGreaterThan(0);
      expect(land).toBeGreaterThan(0);
    }
  });

  it('stands on the ground of the plates where a world has them, as its drawn pages do', () => {
    const plated = { ...planet, tectonics: crustCause(planet) };
    const g = globeOf(plated, radiusM);
    expect(g.crust).toBeDefined();
    const sheet = livingSheet({ planet: plated, radiusM, globe: g }, 0, 2, 0, 0, 65, 65);
    let same = 0, bare = 0, n = 0;
    for (let y = 4; y < 65; y += 6) for (let x = 4; x < 65; x += 6) {
      const h = sheet.h[y * 65 + x]!, d = direction(0, nodeAt(2, x), nodeAt(2, y));
      if (h > -1000) continue;
      same += Math.abs(h - broadGroundM(plated, g, d));
      bare += Math.abs(h - broad(large(plated, d), g.shore, plated));
      n++;
    }
    expect(n).toBeGreaterThan(5);
    expect(same / n).toBeLessThan(0.5 * bare / n);
  });

  it('takes rain and warmth from the climate, colder up high', () => {
    const rainless = face(watersWorldOf({ planet, globe: { ...globe, rain: new Float32Array(globe.rain.length) }, radiusM }));
    const rained = face(world);
    const land = spread(400).filter(d => world.bedHeightM(d, 5000) > 300);
    expect(land.some(d => rained(d, 5000).bodyKind === 'ground-water')).toBe(true);
    expect(land.every(d => rainless(d, 5000).bodyKind !== 'ground-water')).toBe(true);
    const high = land[0]!;
    expect(rained(high, 5000).warmthK).toBeCloseTo(readAt(globe.warmth, CLIMATE_SIDE, high) - lapse(planet) * world.bedHeightM(high, 5000), 6);
  });

  it('lets ground water run down its table, which stands higher where more rain falls, on flat ground too', () => {
    const flat = face({ ...world, rivers: undefined, lakes: undefined, closedBasinAt: undefined, bedHeightM: () => 400,
      climateAt: d => ({ warmthK: 288, windEastMS: 0, windNorthMS: 0, rainMYr: 0.4 + 0.3 * Math.sin(40 * d[1]), currentWarmingK: 0, inlandShare: 1 }) });
    const told = flat([1, 0, 0], 5000);
    expect(told.bodyKind).toBe('ground-water');
    expect(told.flowEastMS).toBeLessThan(0);
    expect(told.flowNorthMS).toBeCloseTo(0, 12);
    expect(Math.hypot(...told.flowVectorBodyMS)).toBeCloseTo(told.flowSpeedMS, 12);
  });

  it('keeps the water of the whirls in every piece of sea', () => {
    const opened = openWaters(world);
    if (!opened.ok) throw new Error(opened.error.kind);
    const told = waterBalance(opened.value, 0n, 150, [200]);
    if (!told.ok) throw new Error(told.error.kind);
    expect(told.value[0]!.boxes).toBeGreaterThan(40);
    expect(told.value[0]!.leftShare.whirls).toBeLessThan(0.05);
  });

  it('has its rivers and lakes where the ground has them, bends and all', () => {
    const at = face(world);
    const r = globe.rivers;
    const great = Array.from({ length: r.length / 10 }, (_, i) => 10 * i).filter(o => r[o + 7]! > 5).sort((a, b) => r[b + 9]! - r[a + 9]!).slice(0, 30);
    let wound = 0, straight = 0;
    for (const o of great) {
      const mid = unit([r[o]! + r[o + 3]!, r[o + 1]! + r[o + 4]!, r[o + 2]! + r[o + 5]!]);
      const kind = at(windingOnto(mid, 1)).bodyKind;
      if (kind === 'river' || kind === 'lake') wound++;
      if (at(mid).bodyKind === 'river') straight++;
    }
    expect(great.length).toBe(30);
    expect(wound).toBeGreaterThan(26);
    expect(straight).toBeLessThan(10);
    let big = 0;
    for (let i = 0; i < globe.lakes.length; i += 6) if (globe.lakes[i + 3]! > globe.lakes[big + 3]!) big = i;
    const middle: Vector3 = [globe.lakes[big]!, globe.lakes[big + 1]!, globe.lakes[big + 2]!];
    expect(at(middle).bodyKind).toBe('lake');
    expect(at(middle).stillLevelM).toBeCloseTo(globe.lakes[big + 4]! + at(middle).level.floodOffsetM, 3);
  });

  it('flows no faster than the great currents of a sea do', () => {
    const at = face(world);
    let fastest = 0, seas = 0;
    for (const dir of spread(300)) {
      const told = at(dir, 5000);
      if (told.bodyKind !== 'sea' || told.depthM < 100) continue;
      fastest = Math.max(fastest, told.flowSpeedMS);
      seas++;
    }
    expect(seas).toBeGreaterThan(50);
    expect(fastest).toBeGreaterThan(0.1);
    expect(fastest).toBeLessThan(4);
  });

  it('has no sea on a world with no water, however low its ground', () => {
    const dry = face({ ...world, waterShare: 0, bedHeightM: () => -500 });
    for (const dir of spread(6)) expect(dry(dir).present).toBe(false);
  });

  it('keeps the sea at the shore of the ground today and moves it only as the clock goes on', () => {
    const opened = openWaters({ ...world, ageGyr: 1.2 });
    if (!opened.ok) throw new Error(opened.error.kind);
    const now = opened.value.at({ dir: [1, 0, 0] }, 0n), later = opened.value.at({ dir: [1, 0, 0] }, BigInt(2 ** 40) * 40_000_000n);
    if (!now.ok || !later.ok) throw new Error('no reading');
    expect(now.value.level.secularSeaLevelM).toBe(0);
    expect(later.value.level.secularSeaLevelM).not.toBe(0);
  });

  it('has vents only at seams of a crust that it has', () => {
    const deep = { ...world, bedHeightM: () => -2400 };
    for (const dir of spread(200)) expect(face(deep)(dir, 5000).column.vent.strength).toBe(0);
  });

  it('gets its swell from where the world\'s wind blows hardest, and none from a calm world', () => {
    const windy = (hard: number): WatersWorld => ({
      ...world,
      bedHeightM: () => -3000,
      climateAt: d => ({ warmthK: 288, windEastMS: d[2] > 0.7 ? hard : 0, windNorthMS: 0, rainMYr: 0.5, currentWarmingK: 0, inlandShare: 0 }),
    });
    const here: Vector3 = [1, 0, 0];
    expect(face(windy(0))(here).wave.swellSignificantHeightM).toBe(0);
    const told = face(windy(18))(here).wave;
    expect(told.swellSignificantHeightM).toBeGreaterThan(0.3);
    expect(told.directionNorth).toBeLessThan(0);
  });

  it('reads high dry ground-water from local neighbours without probing distant ocean fetch', () => {
    let bedReads = 0;
    const highland = face({
      ...world,
      rivers: undefined,
      lakes: undefined,
      closedBasinAt: undefined,
      bedHeightM: () => { bedReads++; return 400; },
      climateAt: d => ({ warmthK: 288, windEastMS: 12, windNorthMS: 0, rainMYr: 0.4 + 0.3 * Math.sin(40 * d[1]), currentWarmingK: 0, inlandShare: 0.2 }),
    });
    const told = highland([1, 0, 0], 1000);
    expect(told.surfacePresent).toBe(false);
    expect(told.bodyKind).toBe('ground-water');
    expect(told.flowEastMS).toBeLessThan(0);
    expect(bedReads).toBe(5);
  });

  it('reads coarse deep-sea surface presence and salinity from local bed depths without strait or fetch rays', () => {
    let bedReads = 0;
    const ocean = face({
      ...world,
      rivers: undefined,
      lakes: undefined,
      closedBasinAt: undefined,
      bedHeightM: () => { bedReads++; return -400; },
      climateAt: () => ({ warmthK: 288, windEastMS: 12, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }),
    });
    const told = ocean([1, 0, 0], 2500);
    expect(told.surfacePresent).toBe(true);
    expect(told.bodyKind).toBe('sea');
    expect(told.depthM).toBeCloseTo(400, 1);
    expect(told.saltGKg).toBeCloseTo(34.8, 6);
    expect(bedReads).toBe(5);
    expect(told.saltGKg).toBeCloseTo(told.column.saltGKg, 12);
    expect(told.wave.heightM).toBe(0);
    expect(told.wave.swashDepthM).toBe(0);

    bedReads = 0;
    const mid = ocean([1, 0, 0], 450);
    expect(mid.surfacePresent).toBe(true);
    expect(mid.bodyKind).toBe('sea');
    expect(bedReads).toBe(5);
    expect(mid.wave.heightM).toBe(0);
    expect(mid.wave.swashDepthM).toBe(0);
  });
});
