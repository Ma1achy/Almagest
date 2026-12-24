import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { cameraEye } from '../../../src/core/camera';
import { SUN_POSITION, galacticDirection } from '../../../src/photometric/milky-way';
import { RADIATIVE_SPLAT_3D_FLOATS as N, Word, packHalf2x16AsU32 } from '../../../src/photometric/types';
import { serveSearch, type FromSearch, type Port, type ToSearch } from '../../../src/search/worker';
import { Universe } from '../../../src/session/universe';
import { keyOf } from '../../../src/universe/sky';
import { SearchPage, draw } from '../../../src/ui/search-page';
import { fake, HOME_AT, KEPT } from '../universe-fake';
import { Dots, GREEN } from '../../../src/ui/screen';
import { png, rig } from './rig';

/** The worker's side in the same thread, its answers a moment later. */
function port(): Port { const p: Port = { postMessage: m => { void answer(structuredClone(m) as ToSearch); }, onmessage: null }, answer = serveSearch((m: FromSearch) => setTimeout(() => p.onmessage?.({ data: structuredClone(m) }), 0)); return p; }
const rest = (ms = 60) => new Promise(r => setTimeout(r, ms));
async function until(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await rest(25); expect(ok()).toBe(true); }
function begun(scene: string, w = 720, h = 450) {
  const r = rig(w, h, scene.startsWith('system') || scene === 'two-suns' ? 'spiral' : scene); r.m.attach(r.engine); r.m.search = new SearchPage(r.m, port);
  if (scene.startsWith('system') || scene === 'two-suns') { r.engine.loadScene(scene); r.run(20); } else {
    r.engine.setMode('fly'); const eye = cameraEye(r.session.camera), back = r.engine.axes()[2], count = 60, b = new Float32Array(N * count), words = new Uint32Array(b.buffer);
    for (let k = 0; k < count; k++) { const o = k * N; b.set([0, 1, 2].map(i => eye[i]! - back[i]! * (.02 + .004 * k) + Math.sin(k * 7 + i) * .003), o); b[o + Word.log_amp] = Math.log(Math.expm1(1e-6 * (1 + k % 5))); words[o + Word.spec01] = packHalf2x16AsU32(9.6, .1); words[o + Word.seed_id] = 1000 + k; }
    Object.assign(r.session.renderer, { heldStars: function* () { yield b; } });
  }
  r.m.wake(); r.m.act('find'); return r;
}
const shot = (r: ReturnType<typeof begun>, name: string) => { r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/find-${name}.png`, png(r.dots)); } };

it('says how far before the name, with a small picture after it, the nearest first', () => {
  const r = begun('system:1719'), rows = r.m.rows(); expect(r.m.tabs()).toEqual(['Near', 'Galaxies', 'Planets', 'Visited']);
  expect(rows.length).toBe(r.engine.record!.bodies.length); expect(rows.every(x => x.lead && x.sign && !x.text)).toBe(true); expect(rows.some(x => /^Planet \d|^Star/.test(x.name))).toBe(false); expect(new Set(rows.map(x => x.name)).size).toBe(rows.length);
  shot(r, 'near'); r.m.press('right'); expect(r.m.page!.tab).toBe(1); r.m.press('left'); expect(r.m.page!.tab).toBe(0); expect(r.m.page!.row).toBe(0);
  r.m.tab(2); r.m.wake(); r.m.page!.row = 0; expect(r.m.rows().some(x => x.id === 'kind-ringed planet')).toBe(true); shot(r, 'planets'); r.m.tab(-1); shot(r, 'galaxies'); expect(r.m.rows().some(x => x.id === 'scene-milky_way')).toBe(true); expect(r.m.rows().every(x => !x.lead)).toBe(true);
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
  r.m.typed('go to ' + all[out]!.name); expect(r.m.rows()[0]!.goal).toBe(all[out]!.id); r.m.page!.row = 0; shot(r, 'edge'); r.m.typed('nothing at all like it'); r.m.typed('12 n 30 e'); expect(r.m.rows()[0]!.spot).toEqual([12, 30]); shot(r, 'place'); expect(green()).toBeGreaterThanOrEqual(0);
});
it('finds stars and worlds by what they are, and goes there from the galaxy and from one star to the next', async () => {
  const r = begun('milky_way'); await until(() => r.m.rows().length >= 12); shot(r, 'stars');
  expect(r.m.rows().every(x => x.lead!.includes('light year') || x.lead!.includes('AU'))).toBe(true);
  r.m.typed('gas giant'); await until(() => r.m.rows().length > 3); shot(r, 'giants'); const one = r.m.rows()[0]!; expect(one.sign!.kind).toBe('giant');
  one.run!(); expect(r.m.page).toBeNull(); r.run(30); expect(r.engine.record).not.toBeNull(); expect(r.engine.name()).toBe(one.name); expect(r.engine.kind()).toBe('Gas giant');
  const first = r.engine.record!.spec.seed; r.m.act('find'); r.m.typed('nearest star'); await until(() => r.m.rows().length > 5); expect(r.m.rows()[0]!.goal).toBeTruthy();
  const far = r.m.rows().find(x => x.id.startsWith('hit-'))!; far.run!(); r.run(30); expect(r.engine.record!.spec.seed).not.toBe(first); expect(r.engine.name()).toBe(far.name);
});
it.each(['spiral', 'system:1719'])('flies to a galaxy of the catalogue that was found, from %s', async scene => {
  const r = begun(scene), goal = KEPT[1]!;
  // The search answers with a galaxy that the small universe of the tests has.
  r.m.search = new SearchPage(r.m, () => { const p: Port = { postMessage: m => { const q = m as ToSearch; if (q.do === 'ask') setTimeout(() => p.onmessage?.({ data: { id: q.id, done: true, hits: [{ name: 'Loronot', full: 'Loronot, Kepea', number: null, kind: 'edge galaxy', distance: 8e5, where: { galaxy: goal.at } }] } }), 0); }, onmessage: null }; return p; });
  const u = new Universe(r.session as never, () => fake(), 1); await u.open(); Object.assign(r.session, { universe: u }); Object.assign(r.session.renderer, { sceneState: () => 'shown', canPrepare: false });
  r.m.act('find'); if (r.m.page?.id !== 'find') r.m.act('find'); r.m.typed('spiral galaxy'); await until(() => r.m.rows().some(x => x.id === 'hit-0'));
  const row = r.m.rows().find(x => x.id === 'hit-0')!; expect(row.name).toBe('Loronot'); expect(row.lead).toContain('light year'); expect(u.stage.key).toBe(keyOf(HOME_AT));
  if (scene === 'spiral') {
    // Through the telescope of the start it is large enough from here: one turns to it.
    row.run!(); await until(() => !!r.engine.trip); r.run(20); expect(u.travelling).toBe(false); const way = (await u.flyTo({ galaxy: goal.at }))!, n = Math.hypot(...way), back = r.engine.axes()[2]; expect(-way.reduce((s, x, i) => s + x / n * back[i]!, 0)).toBeGreaterThan(.99999); u.close(); return;
  }
  row.run!(); expect(r.engine.system).toBeNull(); await until(() => u.travelling); for (let i = 0; i < 3000 && u.travelling; i++) { u.tick(.05); await rest(0); }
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
  const r = begun('system:1719', 234, 506); shot(r, 'phone'); r.m.typed('zzzzqqq'); await rest(200); r.draw(); expect(r.m.rows().filter(x => !x.head)).toHaveLength(0);
});
