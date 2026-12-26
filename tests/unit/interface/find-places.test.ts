import { expect, it } from 'vitest';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { SearchPage, farOnce } from '../../../src/ui/search-page';
import { grouped } from '../../../src/ui/sift';
import { worthSeeing } from '../../../src/ui/worth-seeing';
import { heldStars } from './held-stars';
import { rig } from './rig';

/** The worker's side in the same thread, its answers a moment later. */
function port(): Port { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; }
async function until(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 25)); expect(ok()).toBe(true); }
function begun(late = false) {
  const r = rig(756, 473), stars = heldStars(r); let there = !late; Object.assign(r.session.renderer, { heldStars: () => there ? stars : [] }); r.m.attach(r.engine); r.m.search = new SearchPage(r.m, port); r.m.settings.first = false;
  r.engine.loadScene('system:1719'); r.run(20); r.m.wake(); r.m.act('find'); return { ...r, come: () => { there = true; r.m.touch(); } };
}
it('finds things and places only: no camera, film, setting or command', async () => {
  const { m } = begun();
  for (const q of ['cam', 'camera', 'polaroid', 'exposure', 'film', 'settings', 'undo', 'shutter', 'resolution']) { m.typed(q); m.rows(); await until(() => !m.rows().some(r => r.id === 'searching')); expect(m.rows().filter(r => /^(do|device)-|^(path|program)$/.test(r.id)), q).toEqual([]); expect(m.rows().every(r => r.head || r.sign || r.spot || r.id === 'date'), q).toBe(true); }
});
it('stands in groups, and says what is worth seeing before one types', () => {
  const { m } = begun(), heads = m.rows().filter(r => r.head).map(r => r.name); expect(heads[0]).toBe('This system'); expect(heads).toContain('Worth seeing');
  expect(grouped([{ id: 'a', name: 'a', group: 'X' }, { id: 'b', name: 'b', group: 'Y' }, { id: 'c', name: 'c', group: 'X' }]).map(r => r.name)).toEqual(['X', 'a', 'c', 'Y', 'b']);
  const l = m.engine!.surroundings(), here = worthSeeing(l, 1); expect(worthSeeing(l, 1)).toEqual(here); expect(here.length).toBeGreaterThan(2); expect(here.length).toBeLessThan(5);
  // Other places and other universes offer others; where no star is at hand nothing of stars is offered.
  expect(new Set(Array.from({ length: 12 }, (_, i) => worthSeeing({ ...l, galaxy: { scene: 'spiral', seed: i } }, 1).map(w => w.ask).join())).size).toBeGreaterThan(4); expect(worthSeeing({ ...l, stars: [], place: undefined }, 1)).toEqual([]);
});
it('answers a misspelt wish, also when the stars come after the page has opened', async () => {
  for (const late of [false, true]) { const { m, come } = begun(late); m.typed('rigned plante'); m.rows(); if (late) { await until(() => m.rows().some(r => r.name.startsWith('No stars at hand'))); come(); } await until(() => { m.touch(); return m.rows().some(r => r.id.startsWith('hit-')); }); const hit = m.rows().find(r => r.id.startsWith('hit-'))!; expect(hit.sign!.ring).toBe(true); expect(m.rows()[m.page!.row]!.id).toBe(hit.id); expect(m.rows().find(r => r.head)!.name).toMatch(/^Near other stars/); }
});
it('says a distance once where it is the same for all, and then what sets them apart', () => {
  const row = (name: string, lead: string, differs: string) => ({ id: name, name, lead, differs }), head = { id: 'h', name: 'Near other stars', head: true };
  expect(farOnce([head, row('A', '9 light years', '2 moons'), row('B', '9 light years', '1.4 Earths'), row('C', '9 light years', '')]).map(r => [r.name, r.lead])).toEqual([['Near other stars, 9 light years', undefined], ['A', '2 moons'], ['B', '1.4 Earths'], ['C', undefined]]);
  const mixed = [head, row('A', '9 light years', 'x'), row('B', '9 light years', 'y'), row('C', '11 light years', 'z')]; expect(farOnce(mixed)).toEqual(mixed);
});
it('offers the nearest when nothing is like it', async () => {
  const { m } = begun(); m.typed('zzzzqqq'); m.rows(); await until(() => m.rows().some(r => r.id === 'nothing')); expect(m.rows().map(r => r.name).slice(0, 2)).toEqual(['Nothing like that', 'Nearest']); expect(m.rows().filter(r => !r.head)).toHaveLength(3);
});
it('looks without going, and leaves left and right to the tabs', () => {
  const r = begun(), { m, engine: e, run } = r, i = m.rows().findIndex(x => x.goal && x.goal !== e.nearest()!.id), goal = m.rows()[i]!.goal!; m.page!.row = i;
  const at = [...e.here_()]; m.press('right'); expect(m.page!.tab).toBe(1); m.press('left'); m.page!.row = i; m.act('look'); expect(m.page).toBeNull(); run(20); const way = e.towards(e.sphere(goal)!.position); expect(-way[2]).toBeGreaterThan(.9999); expect(Math.hypot(...e.here_().map((x, k) => x - at[k]!))).toBeLessThan(1);
  m.act('find'); m.page!.row = m.rows().findIndex(x => x.id.startsWith('worth-')); m.act('look'); expect(m.page!.id).toBe('find'); expect(m.told!.text).toBe('Too far to see from here');
});
it('never shows an empty box for a place one was at', () => {
  const { m, engine: e } = begun(), v = e.saved(); m.pictures = [{ ...v, id: 3, system: 'two-suns' }, { ...v, id: 2 }, { ...v, id: 1, system: undefined, scene: 'barred/1' }]; m.tab(0, m.tabs().indexOf('Visited')); m.touch();
  expect(m.rows()).toHaveLength(3); expect(m.rows().every(x => x.sign && (x.sign.kind !== 'picture' || x.sign.image))).toBe(true);
});
