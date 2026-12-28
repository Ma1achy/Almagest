import { describe, expect, it } from 'vitest';
import { cellsAlong, evaluateWayStep, findWay, minimumCostPerMetreS, WayTileStore, wayBase, cellToDirection, directionToCell, groundSourceFromPlanet, type BuildingSample, type WorldWayPoint } from '../../../../../src/makers/built/ways';
import { way, wayPart } from './kit';

const FINE = 4, RADIUS_M = 1600, WALL: BuildingSample = { blockedWall: true, doorWidthM: 0, doorHeightM: 0, ceilingHeightM: 9, floorOffsetM: 0, stepM: 9, indoor: false };
const walled = (id: string, standsAt: (gx: number, gy: number) => boolean) => groundSourceFromPlanet({ worldAddress: `test:${id}`, radiusM: RADIUS_M, heightM: () => 0,
  building: dir => { const c = directionToCell(dir, FINE); return c.face === 0 && standsAt(c.gx, c.gy) ? WALL : null; } });
const spot = (gx: number, gy: number): WorldWayPoint => ({ domain: 'world', worldAddress: 'test', radiusM: RADIUS_M, dir: cellToDirection(0, FINE, gx, gy), layer: 'ground', offsetFromSurfaceM: 0 });
const from = spot(100, 128), to = spot(156, 128), who = wayBase('wheeled');

describe('what is found coarse and what is found fine agree', () => {
  it.each([1, 2, 3])('a long thin wall with one gap far aside is gone round, %i levels up', up => {
    const source = walled(`gap-${up}`, (gx, gy) => gx === 131 && gy > 60 && gy !== 171);
    const whole = way(who, from, to, 0n, source, { fineLevel: FINE, coarseLevel: FINE }), stepped = way(who, from, to, 0n, source, { fineLevel: FINE, coarseLevel: FINE - up });
    expect(stepped.totalCostS / whole.totalCostS).toBeLessThan(1.35);
  }, 60_000);
  it.each([2, 3])('a causeway too narrow for the coarse level is still found, %i levels up', up => {
    const source = walled(`causeway-${up}`, (gx, gy) => gx > 118 && gx < 140 && gy !== 129), whole = way(who, from, to, 0n, source, { fineLevel: FINE, coarseLevel: FINE }), stepped = way(who, from, to, 0n, source, { fineLevel: FINE, coarseLevel: FINE - up });
    expect(stepped.totalCostS / whole.totalCostS).toBeLessThan(up < 3 ? 1.35 : 5);
  }, 60_000);
  it('somebody who walks is where they are, whoever looks and however near', () => {
    const source = walled('hedges', (gx, gy) => gx % 9 === 5 && gy % 5 !== 2), options = { fineLevel: FINE, coarseLevel: FINE - 2 }, whole = way(who, from, to, 0n, source, options), unseen = way(who, from, to, 0n, source, { ...options, refine: { windowIndices: [] } });
    expect(whole.stats.windowsTotal).toBeGreaterThan(1); expect(whole.arriveMoment).toBe(unseen.arriveMoment);
    for (let w = 0; w < whole.stats.windowsTotal; w++) { const part = wayPart(who, from, to, 0n, source, w, options), fine = part.knots.filter(k => k.level === FINE); expect(fine.length).toBeGreaterThan(2); for (const k of fine.slice(1)) expect(whole.knots.some(x => x.arriveMoment === k.arriveMoment && x.dir.every((d, i) => d === k.dir[i]))).toBe(true); }
  }, 60_000);
});

describe('what the search leans on', () => {
  it('finds the one narrow passage into a court the coarse level holds for shut', () => {
    const source = walled('court', (gx, gy) => { const off = Math.max(Math.abs(gx - 156), Math.abs(gy - 128)); return off > 10 && off < 25 && !(gy === 129 && gx < 156); });
    expect(way(who, from, to, 0n, source, { fineLevel: FINE, coarseLevel: FINE - 3 }).stats.coarseLevel).toBeGreaterThan(FINE - 3);
  }, 60_000);
  it('never holds the way left for dearer than the best road could make it', () => {
    const flat = groundSourceFromPlanet({ worldAddress: 'test:road', radiusM: RADIUS_M, heightM: () => 0, roadUse: () => 1e9 }).sample([1, 0, 0], 1, 0n);
    for (const name of ['walker', 'ant', 'grazer', 'wheeled'] as const) for (const slope of [0, -0.05]) {
      const step = evaluateWayStep(wayBase(name), flat, flat, 'ground', 'ground', 0, slope, 1);
      expect(minimumCostPerMetreS(wayBase(name)), name).toBeLessThanOrEqual(step.costS);
    }
  });
});
describe('one store for many searches', () => {
  it('keeps a cell read once and a cell read in four apart', () => {
    const source = walled('apart', gx => gx % 2 === 0), store = new WayTileStore(16), cell = { face: 0, level: FINE - 1, gx: 40, gy: 40 };
    const shares = [FINE - 1, FINE, FINE - 1].map(finest => store.downTo(finest).cell(cell, source, 0n).blockedWallShare);
    expect(shares[0]).toBe(shares[2]);
    expect(shares[1]).toBe(0.5);
    expect(shares[0]).not.toBe(shares[1]);
  });
  it('gives the same way whatever was asked of it before', () => {
    const source = walled('shared', (gx, gy) => gx === 131 && gy > 60 && gy !== 171), store = new WayTileStore(4096), fine = { fineLevel: FINE, coarseLevel: FINE - 2 };
    way(who, from, to, 0n, source, { fineLevel: FINE - 1, store });
    expect(way(who, from, to, 0n, source, { ...fine, store }).knots).toEqual(way(who, from, to, 0n, source, fine).knots);
  }, 60_000);
});
describe('wear', () => {
  it('leaves no gap along a line however far apart its points are', () => {
    const cells = cellsAlong([cellToDirection(0, FINE, 40, 60), cellToDirection(0, FINE, 90, 60)], FINE);
    for (let gx = 40; gx <= 90; gx++) expect(cells.has(`0:${gx}:60`) || cells.has(`0:${gx}:59`) || cells.has(`0:${gx}:61`), `${gx}`).toBe(true);
  });
});
describe('a boat', () => {
  const at = (gx: number, gy: number): WorldWayPoint => ({ ...spot(gx, gy), layer: 'water' }), options = { fineLevel: FINE, coarseLevel: FINE - 1 };
  const sea = (depth: (gx: number, gy: number) => number) => groundSourceFromPlanet({ worldAddress: 'test:sea', radiusM: RADIUS_M, heightM: dir => { const c = directionToCell(dir, FINE); return c.face === 0 ? -depth(c.gx, c.gy) : -9; }, waterSurfaceM: () => 0 });
  it('floats, and goes round a shoal that is too shallow for it', () => {
    const shoal = sea((gx, gy) => gx > 124 && gx < 132 && gy > 110 && gy < 150 ? 0.3 : 6), found = way(wayBase('boat'), at(100, 128), at(156, 128), 0n, shoal, options);
    expect(found.knots.every(k => k.mode === 'swim' && k.offsetFromSurfaceM > -0.06)).toBe(true);
    expect(found.knots.some(k => { const c = directionToCell(k.dir, FINE); return c.gy <= 110 || c.gy >= 150; })).toBe(true);
  }, 60_000);
  it('does not leave the water for land it is sent to', () => { expect(findWay(wayBase('boat'), at(100, 128), at(128, 128), 0n, sea(gx => gx > 124 && gx < 132 ? -2 : 6), options)).toMatchObject({ ok: false, error: { kind: 'no-way' } }); }, 60_000);
});
