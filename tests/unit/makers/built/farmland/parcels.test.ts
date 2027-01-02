import { describe, expect, it } from 'vitest';
import { surveyParcels, parcelsIn, type ParcelCell } from '../../../../../src/makers/built/farmland/parcels';
import { polygonAreaM2 } from '../../../../../src/makers/built/settlements/units';

const cell: ParcelCell = { centreM: [100, -70], sideM: 80, grade: [0.3, 0.2], pattern: 'contour strips', holdings: 2 };

describe('farm parcels', () => {
  it('uses the same boundary on both holdings and keeps it on a contour', () => {
    const [before, after] = parcelsIn(cell);
    const common = before!.filter(point => after!.includes(point));
    expect(common).toHaveLength(2);
    const [a, b] = common;
    expect((a![0] - b![0]) * cell.grade[0] + (a![1] - b![1]) * cell.grade[1]).toBeCloseTo(0, 10);
    expect(polygonAreaM2(before!) + polygonAreaM2(after!)).toBeCloseTo(cell.sideM * cell.sideM, 10);
  });

  it('lays holdings once in a stable order and conserves the surveyed area', () => {
    const survey = { ...cell, pattern: 'survey plots' as const, holdings: 7 };
    const parcels = parcelsIn(survey);
    expect(parcels).toHaveLength(survey.holdings);
    expect(parcelsIn(survey)).toEqual(parcels);
    expect(surveyParcels(survey).next().value).toEqual(parcels[0]);
    expect(parcels.map(polygonAreaM2)).toEqual(Array(survey.holdings).fill(expect.closeTo(cell.sideM ** 2 / survey.holdings)));
  });
});
