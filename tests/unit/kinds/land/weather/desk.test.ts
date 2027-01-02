import { expect, it } from 'vitest';
import { Shelf, type Note, type Room } from '../../../../../src/engine/run/memory/shelf';
import { cloudLand } from '../../../../../src/makers/land/terrain/cloud-ground/index';
import { climateName } from '../../../../../src/kinds/land/weather/core';
import { FINE } from '../../../../../src/kinds/land/weather/columns/pages';
import { Desk, type Tell, type World } from '../../../../../src/kinds/land/weather/desk';

const land = () => { const w = 32, o = new Float32Array(w * w / 2 * 6); for (let y = 0; y < w / 2; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 6; o[i] = Math.hypot(x - 10, y - 8) < 4 ? 600 : -3000; o[i + 3] = 1; } return o; };
const world = (key: string, seed: number): World => ({ key, seed, like: [6.2e6, 7.29e-5, 9.6, 101325, 0], hours: 48, cells: 32, days: 1, wide: 64 });
const memory = () => { const made = new Map<string, object>(), notes = new Map<string, Note>(), room: Room = { get: n => Promise.resolve(made.get(n)), put: (n, m) => { made.set(n.name, m); notes.set(n.name, n); return Promise.resolve(); }, touch: () => Promise.resolve(), drop: ns => { for (const n of ns) { made.delete(n); notes.delete(n); } return Promise.resolve(); }, notes: () => Promise.resolve([...notes.values()]) }; return { made, shelf: new Shelf(room) }; };
const eye = [1, 0, 0] as const, sheets = [{ c: eye, half: 400, size: 128 }];

it('makes a climate once and finds it on the shelf the next time, with the same maps', async () => {
  const { made, shelf } = memory(), said: Tell[] = [], first = new Desk(t => { said.push(t); }, shelf);
  await first.ask({ id: 1, world: world('a', 1), land: land() }); await first.ask({ id: 2, eye, sheets }); await shelf.settled();
  expect([...made.keys()]).toEqual([climateName('a')]); expect(said.some(t => 'ready' in t && t.id === 1)).toBe(true);
  const parts = said.flatMap(t => 'done' in t ? [t.done] : []); expect(parts.length).toBeGreaterThan(0); parts.forEach((x, i) => { expect(x).toBeGreaterThanOrEqual(parts[i - 1] ?? 0); expect(x).toBeLessThanOrEqual(1); });
  const later: Tell[] = [], second = new Desk(t => { later.push(t); }, shelf); await second.ask({ id: 3, world: world('a', 1), land: land() }); await second.ask({ id: 2, eye, sheets });
  expect(later.at(-1)).toEqual(said.at(-1));
});
it('answers while a climate is made, and lets it go when another world is asked for', async () => {
  const said: Tell[] = [], { made, shelf } = memory(), desk = new Desk(t => { said.push(t); }, shelf, (() => { let t = 0; return () => t += 150; })());
  const old = desk.ask({ id: 1, world: world('old', 1), land: land() }); await new Promise(r => setTimeout(r, 50));
  await desk.ask({ id: 2, eye, sheets }); expect(said.find(t => t.id === 2)).toHaveProperty('none');
  await Promise.all([old, desk.ask({ id: 3, world: world('new', 2), land: land() })]); await shelf.settled();
  expect(said.filter(t => 'ready' in t).map(t => t.id)).toEqual([3]); expect([...made.keys()]).toEqual([climateName('new')]);
});
it('hands out windows of the weather it keeps, and none before', async () => {
  const said: Tell[] = [], desk = new Desk(t => { said.push(t); }), box = { x: 62, y: 3, w: 5, h: 4 }, low = { x: 30, y: 2, w: 4, h: 3 };
  await desk.ask({ id: 1, window: { fine: box, land: low } }); expect(said.at(-1)).toHaveProperty('none');
  const l = land(); await desk.ask({ id: 2, world: world('a', 1), land: l }); await desk.ask({ id: 3, window: { fine: box, land: low } }); const t = said.at(-1)!;
  if (!('fine' in t)) throw new Error('no window'); expect(t.fine.length).toBe(5 * 4 * FINE); expect(t.fine.every(Number.isFinite)).toBe(true);
  expect([...t.land.slice(0, 2)]).toEqual([l[(2 * 32 + 30) * 6], l[(2 * 32 + 30) * 6 + 1]]); expect([...t.land.slice(4, 6)]).toEqual([l[2 * 32 * 6], l[2 * 32 * 6 + 1]]);
});
it('makes a land by rows as it makes it whole', () => { const w = 32, all = cloudLand(w); expect([...cloudLand(w, 3, 9)]).toEqual([...all.slice(3 * w * 6, 9 * w * 6)]); });

it('answers a missing land request without discarding the previous weather', async () => {
  const replies: Tell[] = [], desk = new Desk(reply => replies.push(reply));
  await desk.ask({ id: 1, world: world('wet', 1), land: land() });
  await desk.ask({ id: 2, world: world('bare', 2) });
  expect(replies.at(-1)).toMatchObject({ id: 2, none: 'A world needs its land', error: { kind: 'land', world: 'bare' } });
  await desk.ask({ id: 3, eye, sheets });
  expect(replies.at(-1)).toHaveProperty('sheets');
});

it('reports completed stages even when they take less than one work slice', async () => {
  const progress: number[] = [];
  const desk = new Desk(reply => { if ('done' in reply) progress.push(reply.done); }, undefined, () => 0);
  await desk.ask({ id: 4, world: world('quick', 1), land: land() });
  expect(progress).toEqual([0.93, 1]);
});
