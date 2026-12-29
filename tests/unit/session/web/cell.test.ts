import { expect, it } from 'vitest';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../src/core/result';
import { webTile } from '../../../../src/engine/simulate/web/work';
import { EndlessWeb } from '../../../../src/session/web/stream';
import { tilesRound, tileName, widthMpc } from '../../../../src/session/web/reach';
import { TILE, type Vec3 } from '../../../../src/universe/interface';
import { tileName as catalogueTileName } from '../../../../src/universe/rows';
import { tileMpc } from '../../../../src/universe/web/stands';
import { TODAY } from '../../../../src/universe/time/now';
import { testRows } from '../../engine/simulate/web/tiles';

const outside = 2 ** 31 / TILE;
it('refuses the whole tile when its finest host is out of range', () => {
  const made = webTile({ seed: 1, level: 12, cell: [outside, 0, 0] });
  expect(made).toMatchObject({ ok: false, error: { kind: 'cell', index: 2 ** 31 } });
});

it('keeps valid neighbours at the signed lattice boundary', () => {
  const wanted = tilesRound([[outside * tileMpc(12), 0, 0]], [1], 12);
  expect(wanted.some(t => t.cell[0] === outside - 1)).toBe(true);
});

it('leaves the parent uncovered and reports a permanent cell fault once without retrying', async () => {
  let refused = 0;
  const web = new EndlessWeb(async tile => {
    if (tile.level === 6) return succeeded({ rows: testRows(tile, 1), places: new Float32Array(0) });
    refused++;
    return failed({ kind: 'cell', index: 2 ** 31, message: 'Outside the catalogue' });
  }, undefined, { reach: [0, 0] });
  const cell: Vec3 = [0, 0, 0], eye = { frame: universeFrame(), cell, offset: cell };
  web.look(eye);
  await Promise.resolve();
  web.look(eye);
  web.look(eye);
  expect(web.faults.join()).toContain('7/0/0/0');
  expect(web.hasTile({ level: 7, cell }, TODAY.eta)).toBe(false);
  expect([...web.sea.shown].find(t => t.level === 6)?.covered).toBe(0);
  expect(web.tree.count).toBe(1);
  expect(web.coming).toBe(0);
  expect(refused).toBe(1);
  web.destroy();
});

it('shares tile widths and catalogue keys across the stream and its cover', () => {
  expect(widthMpc).toBe(tileMpc);
  expect(tileName).toBe(catalogueTileName);
  expect(tileName({ level: 12, cell: [-1, 0, 2] })).toBe('12/-1/0/2');
});
