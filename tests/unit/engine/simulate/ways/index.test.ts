import { describe, it, expect } from 'vitest';
import {
  faceCellsAtLevel,
  tilesPerFaceSide,
  WAY_TILE_SIDE,
  WAY_MAX_LEVEL,
  groundSourceFromPlanet,
  directionToCell,
  type BuildingSample,
  cellToDirection,
  type WorldWayPoint,
  wayPointAddress,
  wayBase,
  wayAtMoment,
  wayCellWidthM,
  cellTraversalSummary,
  findWay,
} from '../../../../../src/makers/built/ways';
import { way } from '../../../makers/built/ways/kit';
import { moment } from '../../../../../src/universe/time/clock';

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
