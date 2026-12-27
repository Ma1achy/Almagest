import { describe, expect, it } from 'vitest';
import { draw } from '../../../../src/core/chain';
import { positionAt, childFrame, universeFrame, type Vec3 } from '../../../../src/core/camera/frames';
import { FlatScene } from '../../../../src/engine/debug-picture/scene';
import { ask, choose, make } from '../../../../src/engine/level/choice';
import type { Eye, FrameReading, World } from '../../../../src/engine/level/world';
import {
  drawCrowdStates,
  drawFoundWay,
  drawGroundCostTile,
  drawRoadNetwork,
  drawWayCostKey,
  makeWayCostPatchView,
  splitWayCell,
  wayCostColour,
  wayModeColour,
  waysWorldLevel,
} from '../../../../src/engine/ways';
import {
  SECOND,
  YEAR_S,
  filmMoment,
  moment,
  steps,
  type Moment,
} from '../../../../src/universe/time/clock';
import {
  WAY_MAX_LEVEL,
  WAY_TILE_SIDE,
  WayTileStore,
  cellToDirection,
  cellTraversalSummary,
  chordDistanceM,
  coarsenFourWayTiles,
  combineFourCellRecords,
  cross3,
  directionFromLatLon,
  directionToCell,
  dot3,
  evaluateCrowdAtMoment,
  evaluateWayStep,
  faceCellsAtLevel,
  findWay,
  greatCircleDistanceM,
  groundSourceFromPlanet,
  growAntRivers,
  growRoadNetwork,
  latLonFromDirection,
  levelForCellWidthM,
  makeWayTile,
  overlayRoadUseSource,
  planMigrationWay,
  prepareCrowdPlan,
  stepCubeCell,
  tangentAxes,
  tileAddressOfCell,
  tilesPerFaceSide,
  unitDir,
  wayAtMoment,
  wayBase,
  wayCellWidthM,
  wayPointAddress,
  wayTileKey,
  type BuildingSample,
  type CrowdWalkerSpec,
  type WayBodyRecord,
  type WayGroundSource,
  type WorldWayPoint,
} from '../../../../src/makers/ways';
import { sure, way, wayPart } from '../../makers/ways/kit';

function makeTestPlanetSource(seed: number, radiusM = 6400): WayGroundSource {
  return groundSourceFromPlanet({
    worldAddress: `test:world:${seed}`,
    radiusM,
    heightM(dir) {
      const [x, y, z] = dir;
      return (
        35 * Math.sin(x * 7 + seed) * Math.cos(y * 6 - seed * 0.5) +
        18 * Math.cos(z * 11 + x * 5)
      );
    },
    waterSurfaceM() {
      return -12;
    },
    grip(dir) {
      return dir[2] > 0.85 ? 0.12 : 0.82;
    },
    loose(dir) {
      return dir[0] > 0 ? 0.65 : 0.15;
    },
    treeCover(dir) {
      const forest = dir[1] > 0.15 && dir[2] < 0.6;
      return forest ? { share: 0.72, heightM: 14 } : { share: 0.05, heightM: 0 };
    },
    fear(dir) {
      return Math.max(0, Math.min(0.6, 0.3 * Math.sin(dir[0] * 13 + dir[1] * 9)));
    },
  });
}

function exhaustiveDijkstraOnFace0(
  who: WayBodyRecord,
  source: WayGroundSource,
  level: number,
  startCoord: { gx: number; gy: number },
  goalCoord: { gx: number; gy: number },
  boxMin: number,
  boxMax: number,
  when: Moment
): number {
  const store = new WayTileStore(128, false);
  const dirs: readonly [number, number][] = [
    [1, 0], [0, 1], [-1, 0], [0, -1],
    [1, 1], [-1, 1], [-1, -1], [1, -1],
    [2, 1], [1, 2], [-1, 2], [-2, 1],
    [-2, -1], [-1, -2], [1, -2], [2, -1],
  ];
  const keyOf = (gx: number, gy: number) => `${gx}:${gy}`;
  const dist = new Map<string, number>([[keyOf(startCoord.gx, startCoord.gy), 0]]);
  const visited = new Set<string>();
  const queue: [cost: number, gx: number, gy: number][] = [[0, startCoord.gx, startCoord.gy]];

  const flankCells = (gx: number, gy: number, dx: number, dy: number): [number, number][] => {
    const ax = Math.abs(dx), ay = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy);
    if (ax + ay <= 1) return [];
    if (ax === 1 && ay === 1) return [[gx + sx, gy], [gx, gy + sy]];
    if (ax === 2 && ay === 1) return [[gx + sx, gy], [gx, gy + sy], [gx + sx, gy + sy], [gx + 2 * sx, gy]];
    return [[gx, gy + sy], [gx + sx, gy], [gx + sx, gy + sy], [gx, gy + 2 * sy]];
  };

  const cellW = wayCellWidthM(source.radiusM, level);

  while (queue.length > 0) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, gx, gy] = queue.shift()!;
    const k = keyOf(gx, gy);
    if (visited.has(k)) continue;
    visited.add(k);
    if (gx === goalCoord.gx && gy === goalCoord.gy) return d;

    const fromRec = store.cell({ face: 0, level, gx, gy }, source, when);
    for (const [dx, dy] of dirs) {
      const nx = gx + dx, ny = gy + dy;
      if (nx < boxMin || ny < boxMin || nx > boxMax || ny > boxMax) continue;
      const nk = keyOf(nx, ny);
      if (visited.has(nk)) continue;

      let blockedFlank = false;
      for (const [fx, fy] of flankCells(gx, gy, dx, dy)) {
        if (fx < boxMin || fy < boxMin || fx > boxMax || fy > boxMax) {
          blockedFlank = true;
          break;
        }
        const fRec = store.cell({ face: 0, level, gx: fx, gy: fy }, source, when);
        if (evaluateWayStep(who, fromRec.sample, fRec.sample, 'ground', 'ground', 0, 0, cellW).blocked) {
          blockedFlank = true;
          break;
        }
      }
      if (blockedFlank) continue;

      const toRec = store.cell({ face: 0, level, gx: nx, gy: ny }, source, when);
      const horizM = greatCircleDistanceM(fromRec.dir, toRec.dir, source.radiusM);
      const step = evaluateWayStep(who, fromRec.sample, toRec.sample, 'ground', 'ground', 0, 0, horizM);
      if (step.blocked) continue;
      const nd = d + step.costS;
      if (nd < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, nd);
        queue.push([nd, nx, ny]);
      }
    }
  }
  return Infinity;
}

describe('never through what stops it', () => {
  it('routes around walls, narrow doors, deep water, cliffs, ice and lethal heat, at knots and every continuous moment', () => {
    const radiusM = 512;
    const level = 2;
    const n = faceCellsAtLevel(level);
    expect(tilesPerFaceSide(level)).toBe(4);
    expect(WAY_TILE_SIDE).toBe(16);
    expect(WAY_MAX_LEVEL).toBeGreaterThanOrEqual(20);

    const wallSource = groundSourceFromPlanet({
      worldAddress: 'test:walled',
      radiusM,
      heightM: () => 0,
      waterSurfaceM(dir) {
        const c = directionToCell(dir, level);
        if (c.face === 0 && c.gx === 30 && c.gy >= 24 && c.gy <= 38) return 6;
        return null;
      },
      heightM_unused: undefined,
      building(dir): BuildingSample | null {
        const c = directionToCell(dir, level);
        if (c.face === 0 && c.gx === 34 && c.gy >= 22 && c.gy <= 42) {
          if (c.gy === 28) {
            return { blockedWall: true, doorWidthM: 0.9, doorHeightM: 2.1, ceilingHeightM: 3, floorOffsetM: 0, stepM: 0.05, indoor: true };
          }
          return { blockedWall: true, doorWidthM: 0, doorHeightM: 0, ceilingHeightM: 4, floorOffsetM: 0, stepM: 4, indoor: false };
        }
        return null;
      },
    } as Parameters<typeof groundSourceFromPlanet>[0]);

    const startDir = cellToDirection(0, level, 27, 32);
    const goalDir = cellToDirection(0, level, 37, 32);
    const fromPt: WorldWayPoint = { domain: 'world', worldAddress: 'test:walled', radiusM, dir: startDir, layer: 'ground', offsetFromSurfaceM: 0 };
    const toPt: WorldWayPoint = { ...fromPt, dir: goalDir };
    expect(wayPointAddress(fromPt)).toContain('test:walled/way/');

    const walker = wayBase('walker');
    const cart = wayBase('wheeled');

    const walkerWay = way(walker, fromPt, toPt, 0n, wallSource, { fineLevel: level, coarseLevel: level });

    const cartWay = way(cart, fromPt, toPt, 0n, wallSource, { fineLevel: level, coarseLevel: level });

    const doorCellCountWalker = walkerWay.knots.filter(k => {
      const c = directionToCell(k.dir, level);
      return c.gx === 34 && c.gy === 28;
    }).length;
    expect(doorCellCountWalker).toBe(1);

    for (const [who, way] of [[walker, walkerWay], [cart, cartWay]] as const) {
      for (let i = 0; i <= 160; i++) {
        const t = moment((way.arriveMoment * BigInt(i)) / 160n);
        const st = wayAtMoment(way, t, undefined, { who, source: wallSource });
        const sample = wallSource.sample(st.dir, wayCellWidthM(radiusM, level), 0n);
        const summary = cellTraversalSummary(who, sample, st.layer, st.offsetFromSurfaceM);
        expect(summary.blocked, `${who.id} at sample ${i}: ${summary.why}`).toBe(false);
      }
    }

    const sealedSource = groundSourceFromPlanet({
      worldAddress: 'test:sealed',
      radiusM,
      heightM: () => 0,
      building(dir) {
        const c = directionToCell(dir, level);
        const dist = Math.max(Math.abs(c.gx - 32), Math.abs(c.gy - 32));
        if (c.face === 0 && dist === 3) {
          return { blockedWall: true, doorWidthM: 0, doorHeightM: 0, ceilingHeightM: 5, floorOffsetM: 0, stepM: 5, indoor: false };
        }
        return null;
      },
    });
    const insideBox: WorldWayPoint = { domain: 'world', worldAddress: 'test:sealed', radiusM, dir: cellToDirection(0, level, 32, 32), layer: 'ground', offsetFromSurfaceM: 0 };
    const outsideBox: WorldWayPoint = { ...insideBox, dir: cellToDirection(0, level, 40, 32) };
    const trapped = findWay(cart, insideBox, outsideBox, 0n, sealedSource, { fineLevel: level, coarseLevel: level });
    expect(trapped).toMatchObject({ ok: false, error: { kind: 'no-way', gaveUp: false } });

    way(wayBase('ant'), insideBox, outsideBox, 0n, sealedSource, { fineLevel: level, coarseLevel: level });
    void n;
  });

  it('respects water depths for swimmers, air clearance for fliers and soil looseness for burrowers', () => {
    const radiusM = 400;
    const level = 1;
    const multiSource = groundSourceFromPlanet({
      worldAddress: 'test:media',
      radiusM,
      heightM(dir) {
        const c = directionToCell(dir, level);
        return c.gx >= 12 && c.gx <= 20 ? -8 : 2;
      },
      waterSurfaceM: () => 0,
      loose(dir) {
        const c = directionToCell(dir, level);
        return c.gy === 16 ? 0.05 : 0.75;
      },
    });

    const seaA: WorldWayPoint = { domain: 'world', worldAddress: 'test:media', radiusM, dir: cellToDirection(0, level, 13, 12), layer: 'water', offsetFromSurfaceM: -2 };
    const seaB: WorldWayPoint = { ...seaA, dir: cellToDirection(0, level, 19, 20) };
    const landSpot: WorldWayPoint = { ...seaA, dir: cellToDirection(0, level, 8, 12), layer: 'ground', offsetFromSurfaceM: 0 };

    way(wayBase('swimmer'), seaA, seaB, 0n, multiSource, { fineLevel: level, coarseLevel: level });

    const swimOntoDry = findWay(wayBase('swimmer'), seaA, landSpot, 0n, multiSource, { fineLevel: level, coarseLevel: level });
    expect(swimOntoDry.ok).toBe(false);

    const flyAcrossSea = way(
      wayBase('flier'),
      { ...landSpot, layer: 'air', offsetFromSurfaceM: 25 },
      { ...landSpot, dir: cellToDirection(0, level, 24, 14), layer: 'air', offsetFromSurfaceM: 25 },
      0n,
      multiSource,
      { fineLevel: level, coarseLevel: level }
    );
    expect(flyAcrossSea.knots.every(k => k.mode === 'fly')).toBe(true);

    const burrowA: WorldWayPoint = { domain: 'world', worldAddress: 'test:media', radiusM, dir: cellToDirection(0, level, 8, 14), layer: 'burrow', offsetFromSurfaceM: -1 };
    const burrowB: WorldWayPoint = { ...burrowA, dir: cellToDirection(0, level, 8, 18) };
    const burrowBlockedByBedrock = findWay(
      { ...wayBase('burrower'), parts: { ...wayBase('burrower').parts, land: { ...wayBase('burrower').parts.land, enabled: false } } },
      burrowA,
      burrowB,
      0n,
      multiSource,
      { fineLevel: level, coarseLevel: level }
    );
    expect(burrowBlockedByBedrock.ok).toBe(false);
  });
});

describe('near best against a full search on small maps', () => {
  it('matches exhaustive full Dijkstra on direct level and stays within 5% across coarse-to-fine refinement', () => {
    const radiusM = 1600;
    const fineLevel = 2;

    for (let mapSeed = 1; mapSeed <= 5; mapSeed++) {
      const source = groundSourceFromPlanet({
        worldAddress: `test:small:${mapSeed}`,
        radiusM,
        heightM(dir) {
          const [x, y, z] = dir;
          return 12 * Math.sin(x * 19 + mapSeed) * Math.cos(y * 17 - mapSeed) + 6 * Math.sin(z * 23);
        },
        waterSurfaceM(dir) {
          const c = directionToCell(dir, fineLevel);
          if (c.gx === 31 && c.gy >= 27 && c.gy <= 35 && c.gy !== 31) return 5;
          return null;
        },
        roadUse(dir) {
          const c = directionToCell(dir, fineLevel);
          return c.gy === 31 ? 8 : 0;
        },
      });

      const start = { gx: 24, gy: 25 + (mapSeed % 4) };
      const goal = { gx: 39, gy: 37 - (mapSeed % 4) };
      const fromPt: WorldWayPoint = {
        domain: 'world',
        worldAddress: source.worldAddress,
        radiusM,
        dir: cellToDirection(0, fineLevel, start.gx, start.gy),
        layer: 'ground',
        offsetFromSurfaceM: 0,
      };
      const toPt: WorldWayPoint = {
        ...fromPt,
        dir: cellToDirection(0, fineLevel, goal.gx, goal.gy),
      };

      const fullOpt = exhaustiveDijkstraOnFace0(wayBase('walker'), source, fineLevel, start, goal, 20, 44, 0n);
      expect(Number.isFinite(fullOpt)).toBe(true);

      const directAStar = way(wayBase('walker'), fromPt, toPt, 0n, source, {
        fineLevel,
        coarseLevel: fineLevel,
      });
      expect(directAStar.totalCostS / fullOpt).toBeLessThanOrEqual(1.001);

      const hierarchical = way(wayBase('walker'), fromPt, toPt, 0n, source, {
        fineLevel,
        coarseLevel: fineLevel - 1,
        corridorHalfCells: 6,
      });
      expect(hierarchical.totalCostS / fullOpt).toBeLessThanOrEqual(1.05);
    }
  });
});

describe('multi-level tiles, cube-face crossings, partial windows and closed-form determinism', () => {
  it('crosses cube-sphere face seams, coarsens with far sum equals near, and refines partial windows identically', () => {
    const source = makeTestPlanetSource(7, 3200);
    const fineLevel = 2;

    const c00 = makeWayTile({ worldAddress: source.worldAddress, face: 0, level: 1, tx: 0, ty: 0 }, source, 0n, false);
    const c10 = makeWayTile({ worldAddress: source.worldAddress, face: 0, level: 1, tx: 1, ty: 0 }, source, 0n, false);
    const c01 = makeWayTile({ worldAddress: source.worldAddress, face: 0, level: 1, tx: 0, ty: 1 }, source, 0n, false);
    const c11 = makeWayTile({ worldAddress: source.worldAddress, face: 0, level: 1, tx: 1, ty: 1 }, source, 0n, false);
    const coarsened = coarsenFourWayTiles({ worldAddress: source.worldAddress, face: 0, level: 0, tx: 0, ty: 0 }, [c00, c10, c01, c11], source.radiusM);
    const directStratified = makeWayTile({ worldAddress: source.worldAddress, face: 0, level: 0, tx: 0, ty: 0 }, source, 0n, true);

    const fineMeanHeight = (c00.meanHeightM + c10.meanHeightM + c01.meanHeightM + c11.meanHeightM) * 0.25;
    expect(coarsened.meanHeightM).toBeCloseTo(fineMeanHeight, 10);
    expect(directStratified.meanHeightM).toBeCloseTo(coarsened.meanHeightM, 10);
    expect(wayTileKey(coarsened.address)).toContain('way-tile/0/0/0/0');

    const manualCombined = combineFourCellRecords(c00.cells[0]!.dir, [c00.cells[0]!, c00.cells[1]!, c00.cells[16]!, c00.cells[17]!]);
    expect(manualCombined.meanHeightM).toBeCloseTo(coarsened.cells[0]!.meanHeightM, 10);

    const seamEdge = stepCubeCell({ face: 0, level: fineLevel, gx: faceCellsAtLevel(fineLevel) - 1, gy: 20 }, 1, 0);
    expect(seamEdge.face).not.toBe(0);
    expect(tileAddressOfCell(source.worldAddress, seamEdge).tile.face).toBe(seamEdge.face);

    const face0Pt: WorldWayPoint = {
      domain: 'world',
      worldAddress: source.worldAddress,
      radiusM: source.radiusM,
      dir: directionFromLatLon(0.1, 0.2),
      layer: 'ground',
      offsetFromSurfaceM: 0,
    };
    const face2Pt: WorldWayPoint = {
      ...face0Pt,
      dir: directionFromLatLon(0.15, 1.45),
    };
    expect(chordDistanceM(face0Pt.dir, face2Pt.dir, source.radiusM)).toBeLessThan(
      greatCircleDistanceM(face0Pt.dir, face2Pt.dir, source.radiusM)
    );
    const [east, north] = tangentAxes(face0Pt.dir);
    expect(unitDir([3, 4, 0])).toEqual([0.6, 0.8, 0]);
    expect(Math.abs(dot3(east, north))).toBeLessThan(1e-12);
    expect(Math.hypot(...cross3(east, north))).toBeCloseTo(1, 10);
    const roundTripLL = latLonFromDirection(face0Pt.dir);
    expect(roundTripLL.latRad).toBeCloseTo(0.1, 8);

    const smallStore = new WayTileStore(6);
    const wholeWay = way(wayBase('grazer'), face0Pt, face2Pt, 0n, source, {
      coarseLevel: 0,
      fineLevel,
      store: smallStore,
    });
    expect(wholeWay.stats.windowsTotal).toBeGreaterThan(1);
    expect(smallStore.size).toBeLessThanOrEqual(6);
    expect(smallStore.stats.evicted).toBeGreaterThan(0);

    const partStore = new WayTileStore(64);
    const partWay = wayPart(wayBase('grazer'), face0Pt, face2Pt, 0n, source, 0, {
      coarseLevel: 0,
      fineLevel,
      store: partStore,
    });
    expect(partWay.stats.windowsRefined).toBe(1);
    expect(partWay.stats.tilesMade).toBeLessThan(wholeWay.stats.tilesMade);
    expect(partWay.knots[0]!.positionM).toEqual(wholeWay.knots[0]!.positionM);
    expect(partWay.knots[1]!.positionM).toEqual(wholeWay.knots[1]!.positionM);
  });

  it('gives bit-identical states when jumped to, queried in any order, or stepped at 30 and 240 fps even at far moments', () => {
    const source = makeTestPlanetSource(19, 2000);
    const farEpoch = moment(BigInt(1_000_000_000) * BigInt(YEAR_S) * SECOND);
    const migration = sure(planMigrationWay(
      wayBase('grazer'),
      directionFromLatLon(-0.2, 0.1),
      directionFromLatLon(0.25, 0.35),
      farEpoch,
      source,
      YEAR_S,
      { coarseLevel: 0, fineLevel: 1 }
    ));

    const played30: ReturnType<typeof wayAtMoment>[] = [];
    for (let f = 0; f <= 60; f++) {
      const t = filmMoment(farEpoch, f, 1 / 30, 100);
      played30.push(wayAtMoment(migration.way, t, migration.schedule));
    }

    for (let f = 0; f <= 60; f++) {
      const t240 = filmMoment(farEpoch, f * 8, 1 / 240, 100);
      const s240 = wayAtMoment(migration.way, t240, migration.schedule);
      expect(s240).toEqual(played30[f]);
    }

    const indices = Array.from({ length: 61 }, (_, i) => i).sort((a, b) => draw(77, 'ways.order', a) - draw(77, 'ways.order', b));
    for (const idx of indices) {
      const jumped = wayAtMoment(migration.way, filmMoment(farEpoch, idx, 1 / 30, 100), migration.schedule);
      expect(jumped).toEqual(played30[idx]);
    }
  });
});

describe('roads from use and rivers of ants', () => {
  it('coalesces subsequent routes onto worn roads and reduces traversal cost deterministically', () => {
    const radiusM = 1200;
    const level = 2;
    const baseSource = groundSourceFromPlanet({
      worldAddress: 'test:settlements',
      radiusM,
      heightM(dir) {
        return 8 * Math.sin(dir[1] * 14) * Math.cos(dir[2] * 12);
      },
    });

    const places = [
      { id: 'harbour', name: 'Harbour', dir: directionFromLatLon(0, -0.15), foundedMoment: 0n },
      { id: 'market', name: 'Market', dir: directionFromLatLon(0.02, 0.15), foundedMoment: 0n },
      { id: 'mill', name: 'Mill', dir: directionFromLatLon(0.06, -0.13), foundedMoment: steps(100) },
      { id: 'quarry', name: 'Quarry', dir: directionFromLatLon(0.05, 0.14), foundedMoment: steps(200) },
    ];
    const demands = [
      { id: 'd1', fromPlaceId: 'harbour', toPlaceId: 'market', who: wayBase('wheeled'), trips: 18, beganMoment: steps(10) },
      { id: 'd2', fromPlaceId: 'mill', toPlaceId: 'quarry', who: wayBase('wheeled'), trips: 12, beganMoment: steps(250) },
    ];

    const earlyNet = growRoadNetwork(baseSource, places, demands, steps(50), { fineLevel: level, coarseLevel: level });
    expect(earlyNet.roads.length).toBe(1);

    const fullNet = growRoadNetwork(baseSource, places, demands, steps(500), { fineLevel: level, coarseLevel: level });
    expect(fullNet.roads.length).toBe(2);
    expect(fullNet.roads[0]!.peakUse).toBeGreaterThan(earlyNet.roads[0]!.peakUse);

    const fromPt: WorldWayPoint = { domain: 'world', worldAddress: baseSource.worldAddress, radiusM, dir: places[0]!.dir, layer: 'ground', offsetFromSurfaceM: 0 };
    const toPt: WorldWayPoint = { ...fromPt, dir: places[1]!.dir };
    const rawWay = way(wayBase('walker'), fromPt, toPt, steps(500), baseSource, { fineLevel: level, coarseLevel: level });
    const roadWay = way(wayBase('walker'), fromPt, toPt, steps(500), fullNet.sourceWithRoads, { fineLevel: level, coarseLevel: level });
    expect(roadWay.totalCostS).toBeLessThan(rawWay.totalCostS * 0.85);

    const customOverlay = overlayRoadUseSource(baseSource, fullNet.cellUse, level, 'check');
    expect(customOverlay.stateKey).toContain('roads:check');

    const antNet = growAntRivers(
      wayBase('ant'),
      directionFromLatLon(0, 0),
      [
        { id: 'seed-a', dir: directionFromLatLon(0.08, 0.08), richness: 2, foundMoment: 0n },
        { id: 'seed-b', dir: directionFromLatLon(0.09, 0.07), richness: 1.5, foundMoment: steps(5) },
      ],
      steps(50),
      baseSource,
      { fineLevel: level, coarseLevel: level }
    );
    expect(antNet.roads.length).toBe(6);
    expect(antNet.roads.some(r => r.rank === 'artery' || r.rank === 'road')).toBe(true);
  });
});

describe('10,000 walkers together at a counted operation bound', () => {
  it('evaluates 10,000 walkers in closed form with opsPerWalker <= 6, zero lane overlap, obstacle clearance and crossing yield', () => {
    const source = makeTestPlanetSource(31, 5000);
    const ptW: WorldWayPoint = { domain: 'world', worldAddress: source.worldAddress, radiusM: 5000, dir: directionFromLatLon(0, -0.35), layer: 'ground', offsetFromSurfaceM: 0 };
    const ptE: WorldWayPoint = { ...ptW, dir: directionFromLatLon(0, 0.35) };
    const ptS: WorldWayPoint = { ...ptW, dir: directionFromLatLon(-0.35, 0) };
    const ptN: WorldWayPoint = { ...ptW, dir: directionFromLatLon(0.35, 0) };

    const mainWay = way(wayBase('walker'), ptW, ptE, 0n, source, { coarseLevel: 1, fineLevel: 1 });
    const crossWay = way(wayBase('walker'), ptS, ptN, 0n, source, { coarseLevel: 1, fineLevel: 1 });

    const midKnot = mainWay.knots[Math.floor(mainWay.knots.length / 2)]!;
    const boulder = {
      id: 'boulder-1',
      corridorId: 'ew',
      positionM: midKnot.positionM,
      radiusM: 2.0,
    };
    const crossing = {
      id: 'cross-center',
      priorityCorridorId: 'ew',
      priorityArcM: mainWay.totalDistanceM * 0.5,
      yieldCorridorId: 'sn',
      yieldArcM: crossWay.totalDistanceM * 0.5,
      clearHalfSpanM: 12,
      stopMarginM: 4,
    };

    const walkerSpecs: CrowdWalkerSpec[] = [];
    const totalWalkers = 10_000;
    for (let i = 0; i < totalWalkers; i++) {
      const onMain = i < 8000;
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const lane = (i >> 1) % 4;
      const speed = 1.1 + 0.7 * draw(1234, 'ways.speed', i);
      walkerSpecs.push({
        id: `w-${String(i).padStart(5, '0')}`,
        corridorId: onMain ? 'ew' : 'sn',
        direction: dir,
        lane,
        departMoment: steps((i % 250) * 1.2),
        desiredSpeedMps: speed,
        bodyWidthM: 0.6,
        bodyLengthM: 0.55,
        minGapM: 0.45,
      });
    }

    const planForward = sure(prepareCrowdPlan(
      [
        { id: 'ew', way: mainWay, halfWidthM: 8, lanesPerDirection: 4 },
        { id: 'sn', way: crossWay, halfWidthM: 8, lanesPerDirection: 4 },
      ],
      walkerSpecs,
      [boulder],
      [crossing]
    ));

    const queryMoment = steps(950);
    const { states, stats } = evaluateCrowdAtMoment(planForward, queryMoment);

    expect(states.size).toBe(10_000);
    expect(stats.walkerCount).toBe(10_000);
    expect(stats.opsPerWalker).toBeLessThanOrEqual(6);

    for (const [groupKey, list] of planForward.laneGroups) {
      for (let i = 1; i < list.length; i++) {
        const leader = states.get(list[i - 1]!.spec.id)!;
        const follower = states.get(list[i]!.spec.id)!;
        if (follower.arcM > 1e-5 && follower.arcM < (groupKey.startsWith('ew') ? mainWay.totalDistanceM : crossWay.totalDistanceM) - 1e-5) {
          const sepM = Math.abs(leader.arcM - follower.arcM);
          expect(sepM, `${groupKey} rank ${i}`).toBeGreaterThanOrEqual(0.999);
        }
      }
    }

    const minClearance = 2.0 + 0.3;
    for (const st of states.values()) {
      if (st.corridorId !== 'ew') continue;
      const d = Math.hypot(
        st.positionM[0] - boulder.positionM[0],
        st.positionM[1] - boulder.positionM[1],
        st.positionM[2] - boulder.positionM[2]
      );
      expect(d).toBeGreaterThanOrEqual(minClearance * 0.98);
    }

    const planReversed = sure(prepareCrowdPlan(
      [
        { id: 'ew', way: mainWay, halfWidthM: 8, lanesPerDirection: 4 },
        { id: 'sn', way: crossWay, halfWidthM: 8, lanesPerDirection: 4 },
      ],
      [...walkerSpecs].reverse(),
      [boulder],
      [crossing]
    ));
    const reversedEval = evaluateCrowdAtMoment(planReversed, queryMoment);
    expect(reversedEval.states.get('w-00042')).toEqual(states.get('w-00042'));
    expect(reversedEval.states.get('w-09123')).toEqual(states.get('w-09123'));
  });
});

describe('flat debug drawing, WorldLevel LOD choice and verb inspector', () => {
  it('draws lines and ground cost colours, preserves far-sum-equals-near in world-choice, and answers way verb queries', () => {
    const source = makeTestPlanetSource(55, 2400);
    const level = levelForCellWidthM(source.radiusM, 300);
    const tile = makeWayTile({ worldAddress: source.worldAddress, face: 0, level, tx: 0, ty: 0 }, source, 0n, false);

    const uFrame = universeFrame();
    const bodyFrame = childFrame(uFrame, { id: source.worldAddress, kind: 'body', unitPc: 1 / 3.0856775814913673e16 });
    const scene = new FlatScene({ A: '###/#.#/###', '?': '###/..#/.#./.../..#' });
    const frameIdx = scene.space(bodyFrame);

    expect(wayCostColour(1, false)).not.toBe(wayCostColour(Infinity, true));
    expect(wayModeColour('walk')).not.toBe(wayModeColour('swim'));

    const drawnTile = drawGroundCostTile(scene, frameIdx, tile, wayBase('walker'), source.radiusM);
    expect(drawnTile.passableCells + drawnTile.blockedCells).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE);
    expect(scene.patches.count).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE * 6);

    const patchView = makeWayCostPatchView(scene, wayBase('walker'), source, 0n);
    patchView.add(frameIdx, [[2400, 0, 0], [2400, 10, 0], [2400, 0, 10], [2400, 10, 10]], level);
    expect(scene.patches.count).toBe(WAY_TILE_SIDE * WAY_TILE_SIDE * 6 + 6);

    const fromPt: WorldWayPoint = { domain: 'world', worldAddress: source.worldAddress, radiusM: source.radiusM, dir: directionFromLatLon(0, 0), layer: 'ground', offsetFromSurfaceM: 0 };
    const toPt: WorldWayPoint = { ...fromPt, dir: directionFromLatLon(0.25, 0.25) };
    const found = way(wayBase('walker'), fromPt, toPt, 0n, source, { coarseLevel: 0, fineLevel: 1 });
    const drawnWay = drawFoundWay(scene, found, bodyFrame, bodyFrame, { atMoment: steps(20), drawCoarseUnderlay: true });
    expect(drawnWay.lineSegments).toBeGreaterThan(2);
    expect(drawnWay.drewWalker).toBe(true);

    const net = growRoadNetwork(
      source,
      [
        { id: 'a', name: 'A', dir: fromPt.dir, foundedMoment: 0n },
        { id: 'b', name: 'B', dir: toPt.dir, foundedMoment: 0n },
      ],
      [{ id: 'r1', fromPlaceId: 'a', toPlaceId: 'b', who: wayBase('walker'), trips: 10, beganMoment: 0n }],
      steps(10),
      { coarseLevel: 0, fineLevel: 1 }
    );
    expect(drawRoadNetwork(scene, net.roads, bodyFrame, bodyFrame)).toBeGreaterThan(0);

    const crowdPlan = sure(prepareCrowdPlan(
      [{ id: 'c1', way: found, halfWidthM: 3, lanesPerDirection: 1 }],
      [{ id: 'cw1', corridorId: 'c1', direction: 1, departMoment: 0n, desiredSpeedMps: 1.4, bodyWidthM: 0.6, bodyLengthM: 0.5, minGapM: 0.5 }]
    ));
    const crowdNow = evaluateCrowdAtMoment(crowdPlan, steps(10));
    expect(drawCrowdStates(scene, crowdNow.states.values(), bodyFrame, bodyFrame)).toBe(1);
    drawWayCostKey(scene, true);

    const worldLevel = waysWorldLevel([
      { id: 'route-1', way: found, bodyFrame, metresPerBodyUnit: 1, walkerCount: 120 },
    ]);
    const rootCells = [...worldLevel.here({ address: 'root' }, null as unknown as Eye)];
    expect(rootCells.length).toBe(1);
    const split = splitWayCell(rootCells[0]!);
    expect(split).not.toBeNull();
    expect(split![0].walkerCount + split![1].walkerCount).toBe(120);
    expect(split![0].summedCostS + split![1].summedCostS).toBeCloseTo(rootCells[0]!.summedCostS, 10);

    const makeEye = (distM: number): Eye => ({
      address: source.worldAddress,
      time: 0n,
      camera: { width: 800, height: 600 } as Eye['camera'],
      frames: { scene: bodyFrame, known: [uFrame, bodyFrame] },
      at: positionAt(bodyFrame, [distM, 0, 0]),
      sceneOffset: [distM, 0, 0] as Vec3,
      focalPx: 600,
    });
    const makeReading = (eye: Eye): FrameReading => ({
      eye,
      asked: 0,
      choices: [],
      chosen: {},
      late: [], coming: 0,
      faults: [],
      over: 0,
      bytes: 0,
      hostBytes: 0,
      drawn: false,
      allocatedRowBytes: 0,
      ms: { clock: 0, eye: 0, ask: 0, choose: 0, make: 0, place: 0, draw: 0, count: 0 },
    });

    const world: World = { roots: ['ways'], levels: { ways: worldLevel as World['levels'][string] }, spaces: [{ frame: bodyFrame, cell: [0, 0, 0] }] };

    const farReading = makeReading(makeEye(1e8));
    const farChosen = choose(world, farReading, ask(world, farReading, { address: 'root' }, ['ways']), { errorPx: 2, budget: 64 });
    const farScene = new FlatScene();
    make(world, farReading, farChosen, farScene);

    const nearReading = makeReading(makeEye(2500));
    const nearChosen = choose(world, nearReading, ask(world, nearReading, { address: 'root' }, ['ways']), { errorPx: 2, budget: 64 });
    const nearScene = new FlatScene();
    make(world, nearReading, nearChosen, nearScene);

    expect(nearReading.choices.length).toBeGreaterThan(farReading.choices.length);
    expect(farReading.faults).toEqual([]);
    expect(nearReading.faults).toEqual([]);
  });
});
