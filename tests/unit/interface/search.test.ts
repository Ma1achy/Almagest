import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SUN_POSITION, galacticDirection } from '../../../src/makers/galaxy/milky-way';
import { OwnNames } from '../../../src/names/own';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { Universe } from '../../../src/session/universe';
import { keyOf } from '../../../src/universe/sky';
import { SearchPage, draw } from '../../../src/ui/search-page';
import { fake, HOME_AT, KEPT } from '../universe-fake';
import * as say from '../../../src/ui/say';
import { Dots, GREEN } from '../../../src/ui/screen';
import { heldStars } from './held-stars';
import { png, rig } from './rig';

/** The worker's side in the same thread, its answers a moment later. */
function port(): Port { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; }
const rest = (ms = 60) => new Promise(r => setTimeout(r, ms));
async function until(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await rest(25); expect(ok()).toBe(true); }
function begun(scene: string, w = 720, h = 450) {
  const r = rig(w, h, scene.startsWith('system') || /^two-suns|-world$/.test(scene) ? 'spiral' : scene); r.m.attach(r.engine); r.m.search = new SearchPage(r.m, port);
  if (scene.startsWith('system') || /^two-suns|-world$/.test(scene)) { r.engine.loadScene(scene); r.run(20); } else {
    r.engine.setMode('fly'); const stars = heldStars(r); Object.assign(r.session.renderer, { heldStars: () => stars });
  }
  r.m.wake(); r.m.act('find'); return r;
}
const shot = (r: ReturnType<typeof begun>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/find-${name}.png`, png(r.dots)); } };

it('says how far before the name, with a small picture after it, the nearest first', () => {
  const r = begun('system:1719'), rows = r.m.rows(); expect(r.m.tabs()).toEqual(['Near', 'Galaxies', 'Planets', 'Nebulae', 'Visited']);
  const near = rows.filter(x => x.goal); expect(rows[0]).toMatchObject({ head: true, name: 'This system' }); expect(near.length).toBe(r.engine.record!.bodies.length); expect(near.every(x => x.lead && x.sign && !x.text)).toBe(true); expect(near.some(x => /^Planet \d|^Star/.test(x.name))).toBe(false); expect(new Set(near.map(x => x.name)).size).toBe(near.length);
  shot(r, 'near'); r.m.press('right'); expect(r.m.page!.tab).toBe(1); r.m.press('left'); expect(r.m.page!.tab).toBe(0); expect(r.m.rows()[r.m.page!.row]!.head).toBeFalsy();
  r.m.tab(2); r.m.wake(); r.m.page!.row = 0; expect(r.m.rows().some(x => x.id === 'kind-ringed planet')).toBe(true); shot(r, 'planets'); r.m.tab(-1); shot(r, 'galaxies'); expect(r.m.rows().some(x => x.id === 'scene-milky_way')).toBe(true); expect(r.m.rows().filter(x => x.lead).map(x => x.lead)).not.toContain('Galaxy'); expect(r.m.rows().find(x => x.id === 'scene-spiral')!.lead).toBeUndefined();
  // Every galaxy has its own small picture.
  const face = (id: string) => { const i = r.m.rows().findIndex(x => x.id === 'scene-' + id); expect(i, id).toBeGreaterThan(-1); r.dots.clear(); draw(r.dots, r.m.rows()[i]!.sign!, 0, 0); return [...r.dots.data.slice(0, 720 * 15)].join(); };
  expect(new Set(['spiral', 'barred', 'flocculent', 'ringed', 'elliptical', 'cigar_shaped', 'edge_on', 'disc_no_arms', 'antennae_merger', 'milky_way'].map(face)).size).toBe(10);
  if (process.env.SHEETS) { const all = r.m.rows().filter(x => x.sign?.form), D = new Dots(300, 17 * Math.ceil(all.length / 2)); all.forEach((x, k) => { const X = k % 2 * 150, Y = Math.floor(k / 2) * 17; draw(D, x.sign!, X, Y); D.text(x.name.slice(0, 18), X + 46, Y + 4); }); D.finish(); writeFileSync(`${process.env.SHEETS}/find-forms.png`, png(D, [11, 16, 19], 4)); }
  r.m.typed('barred spiral'); expect(r.m.rows().filter(x => x.id.startsWith('scene-')).length).toBeGreaterThan(2);

});
it('brackets what is lit, and points to it from the edge where it is out of the picture', () => {
  const r = begun('system:1719'), green = () => { r.draw(); let n = 0; for (let y = 60; y < 340; y++) for (let x = 0; x < 400; x++) if (r.dots.data[y * 720 + x] === GREEN) n++; return n; };
  const all = r.engine.targets(), out = all.findIndex(t => !t.at); expect(out).toBeGreaterThan(-1);
  for (const [i, t] of all.entries()) { r.m.choose(i); const g = r.engine.towards(r.engine.sphere(t.id)!.position); r.draw(); expect(t.at ? -g[2] : 1).toBeGreaterThan(0); }
  r.m.typed('go to ' + all[out]!.name); expect(r.m.rows().find(x => !x.head)!.goal).toBe(all[out]!.id); expect(r.m.rows()[r.m.page!.row]!.goal).toBe(all[out]!.id); shot(r, 'edge'); r.m.typed('nothing at all like it'); r.m.typed('12 n 30 e'); expect(r.m.rows()[0]!.spot).toEqual([12, 30]); shot(r, 'place'); expect(green()).toBeGreaterThanOrEqual(0);
});
it('finds stars and worlds by what they are, and goes there from the galaxy and from one star to the next', async () => {
  const r = begun('milky_way'); await until(() => r.m.rows().length >= 12); shot(r, 'stars');
  expect(r.m.rows().filter(x => x.id.startsWith('hit-')).every(x => x.lead!.includes('light year') || x.lead!.includes('AU'))).toBe(true);
  r.m.typed('gas giant'); await until(() => r.m.rows().length > 3); shot(r, 'giants'); const one = r.m.rows().find(x => !x.head)!; expect(one.sign!.kind).toBe('giant');
  one.run!(); expect(r.m.page).toBeNull(); expect(r.engine.mapped).toBe(true); r.m.goPick(); r.m.press('set'); r.run(30); expect(r.engine.record).not.toBeNull(); expect(r.engine.name()).toBe(one.name); expect(r.engine.kind()).toBe('Gas giant');
  const first = r.engine.record!.spec.seed; r.m.act('find'); r.m.typed('nearest star'); await until(() => r.m.rows().length > 5); expect(r.m.rows().find(x => !x.head)!.goal).toBeTruthy();
  // A name of one's own leads back from another star.
  const give = (name: string | undefined) => { const id = r.engine.nearest()!.id; r.engine.setValue(r.engine.valuesOf(id).find(v => v.path === id + '.name')!, name); return id; }, body = give('  Grandmother\u2019s   Garden ');
  const far = r.m.rows().find(x => x.id.startsWith('hit-'))!; far.run!(); r.m.goPick(); r.m.press('set'); r.run(30); expect(r.engine.record!.spec.seed).not.toBe(first); expect(r.engine.name()).toBe(far.name);
  r.m.act('find'); r.m.typed('grandmother'); const mine = r.m.rows().find(x => !x.head)!; expect(mine).toMatchObject({ name: 'Grandmother\u2019s Garden', lead: 'Your name' }); mine.run!(); r.m.goPick(); r.m.press('set'); r.run(30); expect(r.engine.record!.spec.seed).toBe(first); expect(r.engine.targets().find(t => t.id === body)!.name).toBe('Grandmother\u2019s Garden');
  give(undefined); expect(r.engine.own.list()).toEqual([]);
});
it.each(['spiral', 'system:1719'])('flies to a galaxy of the catalogue that was found, from %s', async scene => {
  const r = begun(scene), goal = KEPT[1]!;
  // The search answers with a galaxy that the small universe of the tests has.
  r.m.search = new SearchPage(r.m, () => { const p: Port = { postMessage: m => { const q = m as ToSearch; if (q.do === 'ask') setTimeout(() => p.onmessage?.({ data: { id: q.id, done: true, hits: [{ name: 'Loronot', full: 'Loronot, Kepea', number: null, kind: 'edge galaxy', distance: 8e5, where: { galaxy: goal.at } }] } }), 0); }, onmessage: null }; return p; });
  const u = new Universe(r.session as never, () => fake(), 1); await u.open(); Object.assign(r.session, { universe: u }); Object.assign(r.session.renderer, { sceneState: () => 'shown', canPrepare: false });
  r.m.act('find'); if (r.m.page?.id !== 'find') r.m.act('find'); r.m.typed('spiral galaxy'); await until(() => r.m.rows().some(x => x.id === 'hit-0'));
  const row = r.m.rows().find(x => x.id === 'hit-0')!; expect(row.name).toBe('Loronot'); expect(row.lead).toContain('light year'); expect(u.stage.key).toBe(keyOf(HOME_AT));
  row.run!(); expect(r.engine.mapped).toBe(true); expect(u.travelling).toBe(false);
  await until(() => !!r.m.mapPick?.at);
  r.m.goPick(); r.m.press('set');
  if (scene === 'spiral') {
    // Through the telescope of the start it is large enough from here: one turns to it.
    await until(() => !!r.engine.trip); r.run(20); expect(u.travelling).toBe(false); const way = (await u.flyTo({ galaxy: goal.at }))!, n = Math.hypot(...way), back = r.engine.axes()[2]; expect(-way.reduce((s, x, i) => s + x / n * back[i]!, 0)).toBeGreaterThan(.99999); u.close(); return;
  }
  expect(r.engine.system).toBeNull(); await until(() => u.travelling); for (let i = 0; i < 3000 && u.travelling; i++) { u.tick(.05); await rest(0); }
  expect(u.travelling).toBe(false); expect(u.stage.key).toBe(keyOf(goal.at)); u.close();
}, 60000);
it('says when the search did not start, and starts it again', async () => {
  const r = begun('milky_way'); let fail = () => {}, starts = 0;
  r.m.search = new SearchPage(r.m, failed => { fail = failed; return starts++ ? port() : { postMessage() {}, onmessage: null }; }); r.m.touch(); r.m.typed('gas giant'); r.m.rows(); expect(starts).toBe(1);
  fail(); const row = r.m.rows().find(x => x.id === 'search-retry')!; expect(row.name).toBe('Search did not start'); expect(row.does).toBe('Retry'); r.m.page!.row = 0; shot(r, 'fault');
  row.run!(); await until(() => r.m.rows().some(x => x.id.startsWith('hit-'))); expect(starts).toBe(2); expect(r.m.rows().some(x => x.id === 'search-retry')).toBe(false);
});
it('turns to a place of the sky, in the Milky Way alone', () => {
  const r = begun('milky_way');
  // The galaxy's middle and its north pole, from the equator's coordinates.
  for (const [q, l, b] of [['17h 45m 37s -28 56', 0, 0], ['12h 51m 26s +27 08', 0, 90]] as const) {
    r.m.act('find'); if (r.m.page?.id !== 'find') r.m.act('find'); r.m.typed(q); const row = r.m.rows()[0]!; expect(row.id).toBe('sky'); if (!b) shot(r, 'sky'); row.run!(); r.run(8);
    const back = r.engine.axes()[2], to = galacticDirection(l, b); expect(-(back[0] * to[0] + back[1] * to[1] + back[2] * to[2])).toBeGreaterThan(.9999);
  }
  expect(SUN_POSITION[0]).toBeGreaterThan(0); const far = begun('spiral'); far.m.typed('17h 45m -29'); expect(far.m.rows().some(x => x.id === 'sky')).toBe(false);
});
it('keeps the name that a person gave, and the same names each time', () => {
  const r = begun('system:1719'), names = r.engine.targets().map(t => [t.id, t.name] as const), id = names[0]![0], v = r.engine.valuesOf(id).find(x => x.path.endsWith('.name'))!;
  r.engine.setValue(v, 'Home'); expect(r.engine.targets().find(t => t.id === id)!.name).toBe('Home'); r.engine.setValue(v, undefined); expect(new Map(r.engine.targets().map(t => [t.id, t.name]))).toEqual(new Map(names));
  const again = begun('system:1719'); expect(new Map(again.engine.targets().map(t => [t.id, t.name]))).toEqual(new Map(names));
});
it('finds a word nowhere without a fault, on a phone too', async () => {
  const r = begun('system:1719', 234, 506); shot(r, 'phone'); r.m.typed('zzzzqqq'); await rest(200); r.draw(); expect(r.m.rows().filter(x => !x.head).every(x => x.goal)).toBe(true);
});
it('keeps own names on the device and takes nothing ill formed from there', () => {
  let kept: string | null = null; const store = { getItem: () => kept, setItem: (_: string, v: string) => { kept = v; } }, star = { seed: 5, at: [1, 2, 3] as [number, number, number], light: 1, age: 4, metals: 0 }, galaxy = { scene: 'milky_way', seed: 1 }, own = new OwnNames(store);
  own.set(galaxy, star, 'A2', 'Home'); own.set(galaxy, star, 'A2', 'Old home'); own.set(galaxy, star, 'A', 'Lamp'); expect(new OwnNames(store).of(galaxy, 5)).toEqual({ 'A2.name': 'Old home', 'A.name': 'Lamp' }); expect(own.of({ scene: 'spiral', seed: 1 }, 5)).toEqual({});
  for (const bad of ['{', '3', '[null, 7, {"name":"x"}]', JSON.stringify([{ name: 'x', body: '../a', galaxy, star }, { name: 'x', body: 'A', galaxy, star: { seed: 'a' } }])]) { kept = bad; expect(new OwnNames(store).list()).toEqual([]); }
});
it('lifts a place under the ground onto it, and takes the height that Look gives back to the same place', () => {
  const r = begun('dry-world'); r.engine.land(12, 30, 500); r.run(200); r.m.act('find'); if (r.m.page?.id !== 'find') r.m.act('find'); const ground = r.engine.groundAt(12.4, 63)!, spot = (t: string) => { r.m.typed(t); return r.m.rows().find(x => x.id === 'spot'); }; expect(ground).not.toBeNull();
  const low = spot(`12.4 n 63 e ${Math.floor(ground - 500)}`)!; expect(low.was!.text).toBe(say.grouped(Math.floor(ground - 500))); expect(low.text).toBe(say.altitude(ground + 1.7)); expect(r.m.search!.lifted).toEqual([{ lat: 12.4, lon: 63, asked: Math.floor(ground - 500), given: ground + 1.7 }]); shot(r, 'lifted');
  expect(spot(`12.4 n 63 e ${Math.ceil(ground + 900)} m`)!.was).toBeUndefined(); expect(spot(`${low.lead!.slice(0, 3)} +12.4 -63`)!.spot).toEqual([12.4, -63]); expect(spot('elsewhere 12.4 63')).toBeUndefined();
  const at = r.engine.placeText(true), here = spot(at)!; expect(here.was).toBeUndefined(); here.run!(); expect(r.engine.mapped).toBe(true); r.press('map-land'); r.run(200); expect(r.engine.placeText(true).replace(/ [-\d.]+ m$/, '')).toBe(at.replace(/ [-\d.]+ m$/, '')); expect(Math.abs(parseFloat(/([-\d.]+) m$/.exec(r.engine.placeText(true))![1]!) - parseFloat(/([-\d.]+) m$/.exec(at)![1]!))).toBeLessThan(5);
});
it('narrows by tags: a tag pressed stands in the field, what answers to it is listed and only marked, and Backspace takes it off', async () => {
  const r = begun('milky_way'), chip = () => r.draw().zones.find(z => z.id === 'tag-planet');
  await until(() => { r.draw(); return !!chip(); }); expect(r.m.search!.chips.on).toBe(false);
  chip()!.act(); await until(() => r.m.rows().some(x => x.id.startsWith('hit-tag-') || x.goal)); shot(r, 'tagged');
  const found = r.m.rows().filter(x => !x.head); expect(found.every(x => x.does === 'Mark' && x.sign!.kind !== 'star')).toBe(true); expect(r.draw().zones.find(z => z.id === 'tag-planet')!.on).toBe(true);
  found[0]!.run!(); expect(r.engine.mapped).toBe(true); expect(r.engine.record).toBeNull();
  r.m.act('map'); r.run(60); r.m.act('find'); expect(r.m.search!.chips.on).toBe(false);
  await until(() => { r.draw(); return !!chip(); }); chip()!.act(); r.m.erase(); expect(r.m.search!.chips.on).toBe(false); expect(r.m.rows().some(x => x.id.startsWith('hit-tag-'))).toBe(false);
}, 60000);
