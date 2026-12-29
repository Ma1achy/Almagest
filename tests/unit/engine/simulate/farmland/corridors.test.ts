import { expect, it } from 'vitest';
import { farmCorridors } from '../../../../../src/engine/simulate/farmland/corridors';
import { parcelsIn } from '../../../../../src/makers/built/farmland/parcels';
import { polygonAreaM2 } from '../../../../../src/makers/built/settlements/units';

it('takes existing road and river widths out of holdings once, even where they cross', () => {
  const outside = farmCorridors({
    grid: { stepM: 80, streams: [{ points: [[0, -60], [0, 60]], widthsM: [8, 8] }] },
    routes: { routes: [
      { kind: 'road', points: [[-60, 0], [60, 0]], widthM: 6 },
      { kind: 'wire', points: [[-60, 20], [60, 20]], widthM: 18 },
    ] },
  });
  const [land] = parcelsIn({ centreM: [0, 0], sideM: 80, grade: [0, 0], pattern: 'open strips', holdings: 1 });
  const fields = outside(land!);
  expect(fields).toHaveLength(4);
  expect(fields.reduce((area, field) => area + polygonAreaM2(field), 0)).toBeCloseTo((80 - 6) * (80 - 8), 10);
  expect(fields.every(field => field.every(([eastM]) => eastM <= -4) || field.every(([eastM]) => eastM >= 4))).toBe(true);
  expect(fields.every(field => field.every(([, northM]) => northM <= -3) || field.every(([, northM]) => northM >= 3))).toBe(true);
});
