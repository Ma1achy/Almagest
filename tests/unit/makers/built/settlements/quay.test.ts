import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { buildRegionGrid, finishSurvey, gridCellOf } from '../../../../../src/makers/built/settlements/siting/terrain';
import { surveyQuay } from '../../../../../src/makers/built/settlements/town/quay';
import { plainGround } from './settlement-ground';
import { valueOf } from '../../../names/value';

const grid = buildRegionGrid({
  ...plainGround(), elevationM: eastM => -eastM, waterDepthM: eastM => Math.max(0, eastM),
}, 7, { size: 32, halfExtentM: 160 });
const site = { address: 'port', centre: [-5, 5] as const, cellIndex: gridCellOf(grid, -5, 5), rank: 2 };

it('follows the coast, clearing high water and spacing three fishing berths along the wet face', () => {
  const quay = valueOf(finishSurvey(surveyQuay(grid, site, ['boat'], ([eastM]) =>
    succeeded({ sea: eastM > 0, depthM: Math.max(0, eastM), highWaterM: 1.4, tidalRangeM: 2.8, bedHeightM: -eastM, suitable: eastM > 0 }))))!;
  expect(quay.lowWaterM).toBeCloseTo(-1.4);
  expect(quay.bedM).toBeCloseTo(-20.81, 1);
  expect(quay.elevationM).toBeCloseTo(3.5);
  expect(quay.berths).toHaveLength(3);
  expect(quay.frontM[0][0]).toBeCloseTo(20, 1);
  expect(quay.frontM[1][0]).toBeCloseTo(20, 1);
  expect(Math.abs(quay.frontM[0][1] - quay.frontM[1][1])).toBeCloseTo(46);
  for (const berth of quay.berths) {
    expect(berth.atM[0]).toBeCloseTo(20.81, 1);
    expect(berth.maxHullM).toEqual(9);
  }
});

it('leaves an unfit coast without berths and passes a missing water reading to the caller', () => {
  const shallow = finishSurvey(surveyQuay(grid, site, ['boat'], ([eastM]) =>
    succeeded({ sea: eastM > 0, depthM: 0.5, highWaterM: 0.2, tidalRangeM: 0.4, bedHeightM: -0.5, suitable: false })));
  expect(shallow).toEqual(succeeded(undefined));
  const absent = failed({ kind: 'part-not-in-yet', what: 'water' } as const);
  expect(finishSurvey(surveyQuay(grid, site, ['boat'], () => absent))).toEqual(absent);
});

it('keeps the quay opposite the town between survey cell centres', () => {
  const harbour = { ...site, centre: [-5, 2] as const };
  const quay = valueOf(finishSurvey(surveyQuay(grid, harbour, ['boat'], ([eastM]) =>
    succeeded({ sea: eastM > 0, depthM: Math.max(0, eastM), highWaterM: 1.4, tidalRangeM: 2.8, bedHeightM: -eastM, suitable: eastM > 0 }))))!;
  expect(quay.at[1]).toBeCloseTo(harbour.centre[1], 2);
});

it('scores the measured depth and height above the sea independently of the height datum', () => {
  const shore = (levelM: number, depthM: number) => buildRegionGrid({
    ...plainGround(), elevationM: x => levelM + (x > 0 ? -depthM : 1), waterDepthM: x => x > 0 ? depthM : 0,
  }, 7, { size: 32, halfExtentM: 1600 });
  const sea = shore(0, 9), high = shore(500, 9), shallow = shore(-500, 0.25);
  const index = gridCellOf(sea, -50, 50);
  expect(sea.harbourWorth[index]).toBeGreaterThan(0);
  expect(high.harbourWorth[index]).toBeCloseTo(sea.harbourWorth[index]!);
  expect(shallow.harbourWorth[index]).toBe(0);
  expect(shallow.isSea[index]).toBe(0);
});
