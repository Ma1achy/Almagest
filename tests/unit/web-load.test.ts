import { expect, it } from 'vitest';
import { universeFrame, UNIVERSE_CELL_PC, type Vec3 } from '../../src/core/frames';
import { cellBounds, loadWeb, webMarks } from '../../src/session/flight-load';
import { webCentreMpc } from '../../src/session/flight-web';
import { NOW, openCatalogue, placeOf } from '../../src/universe/catalogue';
import { LEAST } from '../../src/universe/hosts';
import type { FarEntries } from '../../src/universe/interface';
import { join } from '../../src/universe/pool';
import { readEntries } from '../../src/universe/sky';

it('delivers the uncut catalogue once in tile order, with one flat mark for each address', () => {
  const sky = openCatalogue(), root = universeFrame();
  const pieces: FarEntries[] = [], marks: Vec3[] = [];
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
    webMarks({
      space(frame, cell) {
        expect(frame).toBe(root);
        expect(cell).toEqual(origin.cell);
        return 7;
      },
      mark(space, x, y, z, colour, size) {
        expect([space, colour, size]).toEqual([7, 0xffffffff, 1]);
        marks.push([x, y, z]);
      },
    }, root, rows);
    expect(marks.length).toBe(cell.total);
  }, radiusMpc);
  expect(cells.length).toBeGreaterThan(1);
  expect(new Set(cells.map(c => [c.level, ...c.cell].join('/'))).size).toBe(cells.length);
  const whole = sky.around(origin, radiusMpc, NOW, LEAST[2]);
  expect(whole.count).toBeGreaterThan(0);
  expect(marks).toHaveLength(whole.count);
  const streamed = join(pieces, false);
  expect(streamed.address).toEqual(whole.address);
  expect(streamed.offset).toEqual(whole.offset);
  expect(streamed.light).toEqual(whole.light);
  const all = pieces.flatMap(part => readEntries(part, origin, Infinity));
  expect(new Set(all.map(r => r.key)).size).toBe(whole.count);
  expect(marks).toEqual(all.map(row => row.at.map(x => x * UNIVERSE_CELL_PC)));
}, 120000);
