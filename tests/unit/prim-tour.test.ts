import { expect, it } from 'vitest';
import { loadUniversePlace } from '../../src/app/bench/load-place';
import { findPlace } from '../../src/app/bench/places';
import { primShare, type PrimRow } from '../../tools/measure/prim-share.ts';
import { makeSessionHost } from './engine/place-host';

it('counts the octree candidates and crossings at the upper edge and star of the system benchmark', async () => {
  const session = makeSessionHost();
  const width = 256, height = 256;
  session.setCamera({ width, height });
  const { start } = await loadUniversePlace(session, findPlace('system'));
  const rows: PrimRow[] = [];
  const only = [2, 3, 6, 7, 63, 64];
  await primShare(session.params, null, [{ name: 'system', camera: start }], width, height, 1, { only }, row => rows.push(row));
  console.log(rows);
  expect(rows.map(r => r.row)).toEqual(only);
  for (const row of rows) {
    expect(row.regionTests).toBe(row.listed.HII ?? 0);
    expect(row.candidates).toBe(Object.values(row.listed).reduce((a, b) => a + b, 0));
    expect(row.regionTests).toBeLessThan(row.candidates);
    expect(row.spans).toBeGreaterThan(0);
    expect(row.candidates).toBeGreaterThanOrEqual(row.met);
    expect(row.met).toBe(Object.values(row.by).reduce((a, b) => a + b, 0));
  }
  const edge = rows.slice(0, 4), middle = rows.slice(4);
  expect(Math.min(...edge.map(r => r.by.HII ?? 0))).toBeGreaterThan(Math.max(...middle.map(r => r.met)));
  expect(Math.min(...edge.map(r => r.spans))).toBeGreaterThan(Math.max(...middle.map(r => r.spans)));
}, 120000);
