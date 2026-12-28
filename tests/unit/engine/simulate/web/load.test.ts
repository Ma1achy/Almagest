import { expect, it } from 'vitest';
import { cellBounds, loadWeb } from '../../../../../src/session/flight/load.dev';
import { webCentreMpc } from '../../../../../src/session/flight/web';
import { NOW, openCatalogue, placeOf } from '../../../../../src/universe/catalogue/index';
import { LEAST } from '../../../../../src/universe/catalogue/hosts';
import type { FarEntries } from '../../../../../src/universe/interface';
import { join } from '../../../../../src/universe/web/pool';
import { readEntries } from '../../../../../src/universe/sky/index';

it('delivers the uncut catalogue once in tile order, each address once', () => {
  const sky = openCatalogue();
  const pieces: FarEntries[] = [];
  const radiusMpc = 4, origin = placeOf(webCentreMpc);
  let timeMs = 100;
  const cells = loadWeb(sky, 'Catalogue worker', () => ++timeMs, (cell, rows) => {
    expect(cell.worker).toBe('Catalogue worker');
    expect(cell.galaxies).toBe(rows.count);
    expect(cell.madeMs).toBe(1);
    expect(cell.elapsedMs).toBe(2 * pieces.length + 1);
    const bounds = cellBounds(cell);
    expect(bounds.lo).toEqual(cell.cell.map(c => c * bounds.edge));
    expect(bounds.level).toBe(cell.level);
    pieces.push(rows);
    expect(pieces.reduce((sum, { count }) => sum + count, 0)).toBe(cell.total);
  }, radiusMpc);
  expect(cells.length).toBeGreaterThan(1);
  expect(new Set(cells.map(c => [c.level, ...c.cell].join('/'))).size).toBe(cells.length);
  const whole = sky.around(origin, radiusMpc, NOW, LEAST[2]);
  expect(whole.count).toBeGreaterThan(0);
  const streamed = join(pieces, false);
  expect(streamed.address).toEqual(whole.address);
  expect(streamed.offset).toEqual(whole.offset);
  expect(streamed.light).toEqual(whole.light);
  const all = pieces.flatMap(part => readEntries(part, origin, Infinity));
  expect(new Set(all.map(r => r.key)).size).toBe(whole.count);
}, 120000);
