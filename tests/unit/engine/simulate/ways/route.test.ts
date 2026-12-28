import { describe, it, expect } from 'vitest';
import {
  groundSourceFromPlanet,
  directionToCell,
  type WorldWayPoint,
  cellToDirection,
  wayBase,
  makeWayTile,
  coarsenFourWayTiles,
  wayTileKey,
  combineFourCellRecords,
  stepCubeCell,
  faceCellsAtLevel,
  tileAddressOfCell,
  directionFromLatLon,
  chordDistanceM,
  greatCircleDistanceM,
  tangentAxes,
  unitDir,
  dot3,
  cross3,
  latLonFromDirection,
  WayTileStore,
  planMigrationWay,
  wayAtMoment,
} from '../../../../../src/makers/built/ways';
import { exhaustiveDijkstraOnFace0 } from './dijkstra';
import { way, wayPart, sure } from '../../../makers/built/ways/kit';
import { makeTestPlanetSource } from './planet';
import { moment, YEAR_S, SECOND, filmMoment } from '../../../../../src/universe/time/clock';
import { draw } from '../../../../../src/core/random/chain';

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
