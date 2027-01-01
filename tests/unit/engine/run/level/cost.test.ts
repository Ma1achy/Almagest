import { expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import { growthOf } from '../../../../../src/makers/life/flora/sites/grown';
import { treesIn } from '../../../../../src/engine/simulate/life/tree/sown';
import { cellsRound, placeContext, placing, settingsOf, type Placed } from '../../../../../src/engine/run/things/place';
import { herb } from '../../../../../src/kinds/life/herb/world';
import { tree } from '../../../../../src/kinds/life/tree/world';
import { farWood } from '../../../../../src/kinds/life/forest-canopy/world';
import { filmGround } from '../../simulate/life/film-ground';
import { start, program } from '../things/worker';
import type { Item } from '../../../../../src/makers/shared/records/things';
import type { Tree } from '../../../../../src/engine/simulate/life/tree/record';
import type { Wood, FarTree } from '../../../../../src/kinds/life/forest-canopy/world';
import type { Bed, Herb } from '../../../../../src/kinds/life/herb/world';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';

const tenDigits = (_: string, v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Number(Math.abs(v) >= 1 ? v.toPrecision(10) : v.toFixed(10)) + 0 : v;
const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data, tenDigits)).digest('hex');
const positions = (items: Item<Tree, object>[]) => items.map(({ n, place, data }) => [n, place, data.form, data.size, data.own, data.open, data.tallM]);

it('compares item hashes to ten digits across machines while catching tenth-digit drift', () => {
  expect(digest([5464916.425770756, -0.0025321581334999997, -0])).toBe(
    digest([5464916.425770756 * (1 + 2 * Number.EPSILON), -0.0025321581334999997 * (1 - 2 * Number.EPSILON), 0]));
  expect(digest([5464916.425770756])).not.toBe(digest([5464916.425770756 * (1 + 1e-9)]));
});

it('measures cold and repeated cells and keeps individual trees and herbs bit for bit', async () => {
  const { ground, note } = filmGround(), code = await program(true);
  const local = placing([tree, herb, farWood]).jobs!.cell!.run;
  for (const [kind, layer] of [[farWood, 2], [herb, 4], [tree, 2]] as const) {
    const worker = await start(code);
    try {
      worker.postMessage({ topic: 'map', value: note });
      const l = kind.place!.layers[layer]!, cell = { ...cellsRound(ground, l.cellM, l.reachM)[0]!, layer };
      const request = (whole: boolean) => ({ whole, kind: kind.id, cell, ground, settings: settingsOf(kind, { amount: 1 }), on: ['herb', 'tree', 'far-wood'] });
      async function ask(whole: boolean) {
        worker.postMessage({ source: 'place', job: 'cell', id: 1, data: request(whole) });
        const [r] = await once(worker, 'message');
        if (r.error) throw Error(r.error);
        return { items: r.made.items as Item<object, object>[], ms: r.ms, parts: r.parts };
      }
      let hash: string | undefined, exact: string | undefined;
      for (const pass of ['cold', 'warm']) {
        const { items, ms, parts } = await ask(true);
        const startRows = performance.now();
        const measured: AnyKind = kind;
        for (const item of items) {
          measured.fixed(item.data);
          for (const part of item.pieces!) measured.piece!.values(part);
        }
        console.log(kind.id, layer, pass, JSON.stringify({ ms, ...parts, rowsMs: performance.now() - startRows }));
        expect(items.length).toBeGreaterThan(0);
        if (exact) expect(JSON.stringify(items)).toBe(exact);
        exact = JSON.stringify(items);
        if (hash) expect(digest(items)).toBe(hash);
        hash = digest(items);
        if (kind === farWood) {
          expect(parts.woodN).toBeGreaterThan(0);
          expect(parts.climateN).toBeLessThan(2000);
          expect((items as Item<Wood, FarTree>[]).every(t => t.data.gather === 2)).toBe(true);
        }
        if (kind === herb) {
          expect(Object.keys(parts.groundOf ?? {}).length).toBeLessThan(10);
          // source: causes.ts BLOCK and BLOCKS_PER_SIDE, a tile is made in blocks since d422ff2d7, 64 of them at most
          expect(parts.groundN ?? 0).toBeLessThan(10 * 64);
          for (const item of items as Item<Bed, Herb>[]) {
            expect(item.data.largest).toBe(Math.max(...item.pieces!.map(p => p.size)));
          }
          if (pass === 'warm') expect(exact).toBe(JSON.stringify((local(request(true)) as Placed).items));
        }
        if (kind === tree && pass === 'warm') {
          const full = await ask(false);
          expect(digest(full.items)).toBe(digest((local(request(false)) as Placed).items));
          // source: full tree rows at the landing found by filmGround from the seeded sea-world sample.
          expect(digest(full.items)).toBe('425877e5fa01e1767796bf91d16f6d53609e378a7c60a09696917a1f6a077fc0');
          expect(digest(positions(items as Item<Tree, object>[]))).toBe(digest(positions(full.items as Item<Tree, object>[])));
          expect(items.some(t => t.whole)).toBe(true);
        }
      }
    } finally { await worker.terminate(); }
  }
});

it('shares the ground across layers and filters by height before reading tree feet', () => {
  const { ground: g } = filmGround(), land = g.land!, radiusM = g.radiusM;
  const cells = cellsRound(g, 130, 600).map(c => ({ ...c, layer: 5 }));
  const cell = cells.find(c => treesIn(placeContext(tree, c, g, fieldsWith([tree], groundOfCell(land, radiusM, c)), settingsOf(tree)), c, true, 28, 60)[Symbol.iterator]().next().value)!;
  const page = groundOfCell(land, radiusM, cell);
  expect(groundOfCell(structuredClone(land), radiusM, { ...cell, layer: 1 })).toBe(page);
  expect(groundOfCell({ ...land, grown: false }, radiusM, cell)).not.toBe(page);
  const fields = fieldsWith([tree], page), ctx = placeContext(tree, cell, g, fields, settingsOf(tree));
  const high = vi.spyOn(page, 'relief');
  const tall = [...treesIn(ctx, cell, true, 28, 60)];
  expect(tall.length).toBeGreaterThan(0);
  expect(high.mock.calls.length).toBe(tall.length);
  high.mockRestore();
  expect(tall).toEqual([...treesIn(ctx, cell, true)].filter(t => t.tallM >= 28 && t.tallM < 60));

  const group = { ...cellsRound(g, 260, 1400)[0]!, layer: 2 };
  const growth = growthOf(worldFor(land, radiusM).living!);
  const stand = vi.spyOn(growth, 'stand');
  const area = fieldsWith([tree], groundOfCell(land, radiusM, group));
  const ask = placeContext(farWood, group, g, area, settingsOf(farWood));
  expect([...farWood.place!.items(ask, group)].length).toBeGreaterThan(0);
  expect(stand).not.toHaveBeenCalled();
  stand.mockRestore();
});
