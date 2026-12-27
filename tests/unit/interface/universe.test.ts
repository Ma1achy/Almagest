import { afterEach, expect, it, vi } from 'vitest';
import { FIRST, Universes, fromFile, randomSeed, readMade, toFile } from '../../../src/ui/universes';
import { isUniverse, universeOf } from '../../../src/names/universe';
import { UNIVERSES } from '../../../src/ui/digicam';
import { ANSWERED } from '../../../src/ui/universe-page';
import { mkdirSync, writeFileSync } from 'node:fs';
import { png, rig } from './rig';

/** The page with an engine whose universes are there at once, or fail. */
function begun(answer: () => Promise<void> = () => Promise.resolve()) {
  const r = rig(720, 450), asked: [number, string][] = []; r.m.attach(r.engine);
  r.m.universe = r.engine.universePage(r.m, r.m.out.store);
  Object.assign(r.session, { beginUniverse: (start: string) => { asked.push([r.engine.universe, start]); return answer(); } });
  r.m.settings.first = false; r.m.menu!.out(); r.m.open('universe', {}, true); const row = (id: string) => r.m.rows().find(x => x.id === id)!;
  return { ...r, asked, row };
}
const settled = () => new Promise(done => setTimeout(done, 10));
afterEach(() => vi.restoreAllMocks());

it('makes a universe from words, and the same words are the same universe for everybody', async () => {
  const { m, engine, row, asked } = begun();
  expect(row('universe-seed').type!('Rainy  Tuesday')).toBe(true); expect(m.universe!.draft!.seed).toBe(819124411); expect(universeOf('rainy tuesday')).toBe(819124411);
  row('name').type!('Autumn'); row('start-in').step!(1); row('create').run!(); expect(m.universe!.making).toBe(true); expect(m.outside).toBe(true); expect(m.told?.text).toBe('Making Autumn'); await settled();
  expect(asked).toEqual([[819124411, 'barred']]); expect(engine.shelf.list.map(u => [u.name, u.seed, u.start])).toEqual([['Autumn', 819124411, 'barred']]);
  expect(engine.universe).toBe(819124411); expect(engine.saved().universe).toBe(819124411); expect(m.universe!.making).toBe(false);
  expect(JSON.stringify(engine.shelf.list)).not.toMatch(/tuesday/i);
});
it('says the range for a number that is no universe', () => {
  const { m, row } = begun(), was = m.universe!.draft?.seed ?? (m.rows(), m.universe!.draft!.seed);
  for (const t of ['0', '-4', '2147483648']) { expect(row('universe-seed').type!(t)).toBe(false); expect(m.told?.text).toBe('From 1 to 2,147,483,647, or words'); } expect(m.universe!.draft!.seed).toBe(was);
  for (let i = 0; i < 200; i++) expect(isUniverse(randomSeed())).toBe(true);
});
it('stays where it was when a universe cannot be made', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { m, engine, row } = begun(() => Promise.reject(new Error('Nothing like that within reach'))), was = engine.saved().hash;
  m.rows(); row('create').run!(); await settled(); expect(engine.saved().hash).toBe(was); expect(engine.universe).toBe(1); expect(engine.shelf.list).toEqual([]); expect(m.told).toMatchObject({ colour: 'amber' });
});
it('comes back to the last place of a saved universe, and pictures lead into theirs', async () => {
  const { m, engine, row, asked } = begun(); m.rows(); m.universe!.draft!.seed = 20713; row('create').run!(); await settled(); m.universe!.stamp(); const kept = engine.saved();
  m.open('made', { slot: '0' }); row('enter').run!(); await settled(); expect(engine.universe).toBe(1); expect(asked).toHaveLength(2);
  m.open('made', { slot: String(engine.shelf.list[0]!.id) }); row('enter').run!(); await settled(); expect(engine.universe).toBe(20713); expect(asked).toHaveLength(2);
  engine.begin(1, 'spiral'); expect(engine.restore(kept)).toBe(true); expect(engine.universe).toBe(20713);
});
it('holds how common life is in its record; its last view, a copy and a step back only follow', async () => {
  const { m, engine, row } = begun(); m.rows(); m.universe!.draft!.seed = 20713; row('create').run!(); await settled(); const a = engine.shelf.list[0]!; engine.setCommon({ imagined: .3 }); m.universe!.stamp(); expect(a.imagined).toBe(.3);
  // Changed on its page while one is elsewhere: the view it kept says .3, the record .8.
  m.open('made', { slot: '0' }); row('enter').run!(); await settled(); expect(engine.common).toEqual({ imagined: 0, peoples: 0 }); a.imagined = .8; a.peoples = .1;
  m.open('made', { slot: String(a.id) }); row('enter').run!(); await settled(); expect(engine.universe).toBe(20713); expect(engine.common).toEqual({ imagined: .8, peoples: .1 });
  engine.history.edit(() => { engine.session.obs.displayGainMult = 3; }); engine.setCommon({ peoples: 0 }); expect(engine.history.undo()).toBe(true); expect(engine.common).toEqual({ imagined: .8, peoples: 0 }); expect(engine.history.steps).toBeGreaterThanOrEqual(0);
  const b = engine.shelf.add({ ...a, name: 'B' }); m.open('made', { slot: String(b.id) }); row('enter').run!(); await settled(); engine.setCommon({ imagined: .5 }); expect([a.imagined, b.imagined]).toEqual([.8, .5]);
  // The first universe has no record: there it is a step like any other.
  m.open('made', { slot: '0' }); row('enter').run!(); await settled(); engine.setCommon({ imagined: 1 }); expect(engine.common.imagined).toBe(1); engine.history.undo(); expect(engine.common.imagined).toBe(0);
});
it('asks before it deletes, and leaves the pictures of a copy with the same seed', async () => {
  const { m, engine, row } = begun(), dropped: number[] = []; m.out.dropPicture = id => { dropped.push(id); };
  const a = engine.shelf.add({ name: 'A', seed: 7, start: 'spiral' }), v = engine.saved(); m.pictures = [{ ...v, id: 1, universe: 7 }, { ...v, id: 2 }];
  m.open('universes'); m.open('made', { slot: String(a.id) }, true); row('copy-made').run!(); const copy = Number(m.page!.slot); expect(copy).not.toBe(a.id);
  row('delete-made').run!(); expect(row('delete-made').text).toBe('Sure?'); row('delete-made').run!(); expect(dropped).toEqual([]); expect(engine.shelf.list.map(u => u.id)).toEqual([a.id]);
  m.open('made', { slot: String(a.id) }); row('delete-made').run!(); expect(row('delete-made').text).toBe('With 1 picture?'); row('delete-made').run!(); expect(dropped).toEqual([1]); expect(m.pictures.map(p => p.id)).toEqual([2]);
  m.open('made', { slot: String(FIRST.id) }); expect(m.rows().map(r => r.id)).toEqual(['enter', 'copy-made', 'made-file']);
});
it('goes through a file without date and name of the place, and takes nothing that is no universe', () => {
  const { m, engine } = begun(), made = engine.shelf.add({ name: 'Long night', seed: 99, start: 'void', last: { ...engine.saved(), name: 'My garden', when: 1.7e12 } }), json = toFile(made);
  expect(json).not.toMatch(/garden|1700000000000|"when"/); expect(fromFile(json)).toMatchObject({ name: 'Long night', seed: 99, start: 'void', last: { hash: made.last!.hash } });
  for (const bad of ['', '{}', '[1]', 'null', '{"almagest":"universe","name":"x","seed":0}', '{"almagest":"universe","seed":5}']) { expect(fromFile(bad)).toBeNull(); expect(m.universe!.take(bad)).toBe(false); }
  expect(m.universe!.take(json)).toBe(true); expect(m.page).toMatchObject({ id: 'made' }); expect(engine.shelf.list).toHaveLength(2);
});
it('keeps its shelf, and reads a broken one as far as it can', () => {
  const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }, u = new Universes(store); u.add({ name: 'A', seed: 5, start: 'cluster' });
  expect(new Universes(store).list).toEqual(u.list); kept.set('almagest.universes', '[{"name":"B","seed":6,"start":"nowhere"},{"seed":-1},7]'); expect(new Universes(store).list).toEqual([{ id: 1, name: 'B', seed: 6, start: 'spiral' }]);
  kept.set('almagest.universes', '{'); expect(new Universes(store).list).toEqual([]); expect(readMade({ name: 'x', seed: 2 ** 31 })).toBeNull();
});
it('sets how common imagined life and peoples are: in a new one, in the one that is open, and in another', async () => {
  const { m, engine, row, dots, draw } = begun(), shot = (name: string) => { draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/universe-${name}.png`, png(dots)); } };
  // Without a maker that answers to them there are no rows.
  expect(m.rows().filter(r => r.id.startsWith('common-')).map(r => r.id)).toEqual(ANSWERED.map(k => 'common-' + k)); m.universe!.settings = new Set(['imagined', 'peoples']); m.touch(); shot('both');
  expect([row('common-imagined').text, row('common-peoples').text]).toEqual(['None', 'None']); row('common-imagined').step!(1); row('common-imagined').step!(1); row('common-peoples').set!(1); expect([row('common-imagined').text, row('common-peoples').text]).toEqual(['Rare', 'Common']); shot('new');
  row('common-imagined').step!(-1); row('common-imagined').step!(-1); row('common-imagined').step!(-1); expect(row('common-imagined').share).toBe(0); row('common-imagined').set!(.5); m.universe!.draft!.seed = 20713; row('create').run!(); await settled();
  const a = engine.shelf.list[0]!; expect([a.imagined, a.peoples]).toEqual([.5, 1]); expect(engine.common).toEqual({ imagined: .5, peoples: 1 }); m.open('made', { slot: String(a.id) }); row('common-peoples').set!(0); expect(engine.common).toEqual({ imagined: .5, peoples: 0 }); expect(a.peoples).toBeUndefined(); shot('open');
  // One that is not open keeps them for the next time, and the one that is open stays as it is.
  const b = engine.shelf.add({ name: 'B', seed: 5, start: 'spiral' }); m.open('made', { slot: String(b.id) }); row('common-imagined').set!(1); expect(b.imagined).toBe(1); expect(engine.common.imagined).toBe(.5); shot('other');
  m.open('made', { slot: '0' }); expect(m.rows().some(r => r.id.startsWith('common-'))).toBe(false);
});
it('fits a phone and a low window', () => {
  for (const [w, h] of [[234, 506], [506, 234]] as const) { const r = rig(w, h); r.m.attach(r.engine); r.m.settings.first = false; r.m.menu!.out(); r.m.open('universe'); const l = r.draw(); for (const z of l.zones.filter(z => z.id.startsWith('row-'))) { expect(z.x).toBeGreaterThanOrEqual(0); expect(z.x + z.w).toBeLessThanOrEqual(w + 4); } if (process.env.SHEETS) writeFileSync(`${process.env.SHEETS}/universe-${w}.png`, png(r.dots)); }
});
it('leads nowhere when the page is left out', () => {
  const { m, engine } = begun(); m.menu!.goOn(); expect(m.found('main menu').some(r => r.id === 'main-menu')).toBe(true); m.open('places', { tab: 1 }); expect(m.rows()[0]!.id).toBe('main-menu');
  m.universe = m.menu = null; m.touch(); expect(m.rows().some(r => r.id === 'main-menu')).toBe(false); expect(m.found('main menu').some(r => r.id === 'main-menu')).toBe(false);
  m.open('universe'); expect(m.rows()).toEqual([]); expect(engine.shelf.list).toEqual([]);
});
it('is there for visitors only when the switch says so', () => { const { m, engine } = rig(720, 450); m.attach(engine); expect(!!m.universe).toBe(UNIVERSES); expect(!!m.menu).toBe(UNIVERSES); });
