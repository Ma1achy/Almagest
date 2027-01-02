import { describe, expect, it } from 'vitest';
import {
  buildLocalFieldPatchwork,
  buildRegionGrid,
  buildTownAt,
  buildingFootprintsForLot,
  deriveWorldPeople,
  distanceToPolylineM,
  evaluateCivilisationAt,
  momentAtElapsedYears,
  planRegionSettlements,
  ploughSway,
  polygonsOverlap,
} from '../../../../../src/makers/built/settlements';
import { EARTH, EARTH_GIVES } from './civilisation-worlds';
import { plainGround } from './settlement-ground';

const record = deriveWorldPeople(
  { ...EARTH, gives: EARTH_GIVES },
  { peoplesRarity: 1 },
  { forcePresent: true, originMoment: 0n, development: { choosesToStay: false } },
)!;
const at = (years: number) => evaluateCivilisationAt(record, momentAtElapsedYears(0n, years));
const grid = buildRegionGrid(plainGround(), 42, { size: 48, halfExtentM: 9600 });

describe('ported organic town and field laws', () => {
  it('matches the old reversed-S plough sway law and produces organic fields with curved strips', () => {
    expect(ploughSway(0)).toBeCloseTo(0, 12);
    expect(ploughSway(0.25)).toBeCloseTo(-0.035, 12);
    expect(ploughSway(0.5)).toBeCloseTo(0, 12);
    expect(ploughSway(0.75)).toBeCloseTo(0.035, 12);
    expect(ploughSway(1)).toBeCloseTo(0, 12);

    const earlySnap = at(record.plan.steps.farming.firstReachedYears! + 80);
    const settlements = planRegionSettlements(grid, record, earlySnap, 'test/region/0', 42, { maxSites: 8 });
    const site = settlements.sites.find(s => !s.camp)!;
    const unenclosedRecord = { ...record, baseRecord: { ...record.baseRecord, society: { ...record.baseRecord.society, enclosed: 0.1 } } };
    const fields = buildLocalFieldPatchwork(site.centre, 1400, grid, settlements, unenclosedRecord, earlySnap, true);
    expect(fields.length).toBeGreaterThan(25);
    expect(fields.some(piece => piece.strips.length > 0)).toBe(true);
    expect(new Set(fields.map(piece => piece.cover)).size).toBeGreaterThanOrEqual(3);

    const denseForestGrid = buildRegionGrid({ ...plainGround(), woodDensity: () => 0.92 }, 14, { size: 48, halfExtentM: 2400 });
    const forestReg = planRegionSettlements(denseForestGrid, record, earlySnap, 'test/region/forest', 14, { maxSites: 4 });
    const forestSite = forestReg.sites.find(s => !s.camp)!;
    const cleared = buildLocalFieldPatchwork(forestSite.centre, 1400, denseForestGrid, forestReg, unenclosedRecord, earlySnap, true);
    const arable = cleared.filter(piece => piece.cover === 'corn' || piece.cover === 'spring' || piece.cover === 'fallow');
    expect(arable.length).toBeGreaterThan(10);
    expect(arable.some(piece => piece.strips.length > 0)).toBe(true);
  });

  it('lays non-overlapping street-fronting plots, leaves villages unwalled, and builds terraced quarters in steam cities', () => {
    const farmSnap = at(record.plan.steps.farming.firstReachedYears! + 120);
    const farmReg = planRegionSettlements(grid, record, farmSnap, 'test/region/0', 42, { maxSites: 8 });
    const villageSite = farmReg.sites.find(s => s.tier === 'village' || s.tier === 'hamlet')!;
    const village = buildTownAt(villageSite, grid, record, farmSnap);
    expect(village.wall).toBeNull();
    expect(village.plots.length).toBeGreaterThan(8);

    const nonSacredVillage = village.plots.filter(plot => plot.use !== 'sacred');
    for (const plot of nonSacredVillage) {
      const a = plot.ring[plot.frontEdgeIndex]!;
      const b = plot.ring[(plot.frontEdgeIndex + 1) % plot.ring.length]!;
      const frontMid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5] as const;
      const minDist = Math.min(
        ...village.streets.map(street => distanceToPolylineM(street.points, frontMid[0], frontMid[1]).distanceM - street.widthM * 0.5),
      );
      expect(minDist).toBeLessThan(3.5);
    }

    for (let i = 0; i < village.plots.length; i++) {
      for (let j = i + 1; j < village.plots.length; j++) {
        expect(polygonsOverlap(village.plots[i]!.ring, village.plots[j]!.ring, 0.25)).toBe(false);
      }
    }

    const steamYear = record.plan.steps.steam.firstReachedYears! + 150;
    const steamSnap = at(steamYear);
    const steamReg = planRegionSettlements(grid, record, steamSnap, 'test/region/0', 42, { maxSites: 8 });
    const citySite = steamReg.sites[0]!;
    const city = buildTownAt(citySite, grid, record, steamSnap);
    expect(city.plots.some(plot => plot.planForm === 'terrace' && plot.closed === true)).toBe(true);
    expect(city.plots.some(plot => plot.use === 'work-factory' || plot.use === 'work-smith')).toBe(true);
    for (let i = 0; i < city.plots.length; i++) {
      for (let j = i + 1; j < city.plots.length; j++) {
        expect(polygonsOverlap(city.plots[i]!.ring, city.plots[j]!.ring, 0.25)).toBe(false);
      }
    }
  });

  it('places closed terrace footprints on the front edge and sets detached villas back into gardens', () => {
    const lotRing = [[0, 0], [12, 0], [12, 36], [0, 36]] as const;
    const terrace = buildingFootprintsForLot({ ring: lotRing, frontEdgeIndex: 0, use: 'home', planForm: 'terrace', closed: true, plotSeed: 7 })[0]!;
    const villa = buildingFootprintsForLot({ ring: lotRing, frontEdgeIndex: 0, use: 'home', planForm: 'villa', closed: false, plotSeed: 7 })[0]!;
    const terraceMinY = Math.min(...terrace.map(pt => pt[1]));
    const villaMinY = Math.min(...villa.map(pt => pt[1]));
    expect(terraceMinY).toBeLessThanOrEqual(1.5);
    expect(villaMinY).toBeGreaterThan(5);
  });
});
