import { expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { png, rig } from './rig';

const settled = () => new Promise(done => setTimeout(done, 10));
function outside(w = 756, h = 473, kept?: Map<string, string>) {
  const r = rig(w, h); if (kept) for (const [k, v] of kept) r.kept.set(k, v); r.m.attach(r.engine);
  Object.assign(r.session, { beginUniverse: () => Promise.resolve() }); r.m.menu!.begin();
  const row = (id: string) => r.m.rows().find(x => x.id === id)!, ids = () => r.m.rows().map(x => x.id), shot = (name: string) => { const l = r.draw(); if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/menu-${name}.png`, png(r.dots)); } return l; };
  return { ...r, row, ids, shot };
}
/** What went through a link: fifteen digits, its fields in any order. */
const rough = (json: string | undefined) => JSON.stringify(JSON.parse(json ?? 'null', (_, x: unknown) => typeof x === 'number' ? Number(x.toPrecision(12)) : x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort((p, q) => p[0] < q[0] ? -1 : 1)) : x));
const LINES = ['go-on', 'universe', 'universes', 'pictures', 'settings', 'about'];

it('stands outside: no wheel, no modes, and nothing a hand does moves the scene', () => {
  const { m, engine, ids, draw, hold, press } = outside(); expect(m.outside).toBe(true); expect(ids()).toEqual(LINES);
  const l = draw(); expect(l.zones.map(z => z.id)).toEqual(LINES.map(x => 'row-' + x)); expect(l.areas[0]).toEqual({ x: 0, y: 0, w: 756, h: 473 });
  const mode = engine.mode; for (const id of ['fly', 'camera', 'map', 'shutter', 'find', 'hide', 'new', 'look', 'measure', 'undo'] as const) m.act(id); m.pick([700, 400]); expect([engine.mode, engine.mapped, m.hidden, m.page!.id, m.outside]).toEqual([mode, false, false, 'menu', true]);
  // The first keys are for inside: walking the menu does not count as knowing them.
  hold('ArrowDown'); expect(m.page!.row).toBe(1); expect(m.settings.first).toBe(true); hold('Escape'); expect(m.outside).toBe(true);
  press('row-go-on'); expect(m.outside).toBe(false); expect(m.awake).toBe(false); expect(m.beginning).toBe(true);
});
it('turns slowly behind the menu, and what one left comes back to the last digit', () => {
  for (const scene of ['spiral', 'two-suns']) {
    const r = outside(), { m, engine: e, run } = r; e.loadScene(scene); expect(m.outside).toBe(false); run(5); const was = JSON.stringify(e.session.camera), view = e.saved();
    m.menu!.out(); run(4); expect(JSON.stringify(e.session.camera)).not.toBe(was); expect(e.trip).toBeNull();
    // What is written down is the view one left, not where it has turned to.
    m.universe!.stamp(); expect(e.shelf.left!.view.hash).toBe(view.hash);
    m.esc(); expect(m.outside).toBe(false); for (let i = 0; i < 400 && e.trip; i++) run(.1); expect(JSON.stringify(e.session.camera)).toBe(was);
    e.still = true; m.menu!.out(); run(2); expect(JSON.stringify(e.session.camera)).toBe(was); m.esc();
  }
});
it('is reached by Esc once nothing else is open, and from the lists', () => {
  const { m, press } = outside(); press('row-go-on'); m.wake(); m.open('find'); m.esc(); expect(m.outside).toBe(false); m.esc(); expect([m.awake, m.outside]).toEqual([false, false]); m.esc(); expect(m.outside).toBe(true);
  m.esc(); m.wake(); m.open('places', { tab: 1 }); expect(m.rows()[0]!.id).toBe('main-menu'); m.press('set'); expect(m.outside).toBe(true);
});
it('resumes an unshelved visit with its own settings and moment', () => {
  const last = outside();
  last.m.menu!.goOn();
  last.engine.setCommon({ imagined: .7, peoples: .2, metals: -.3 });
  last.engine.setMoment(-123456789n);
  last.m.universe!.stamp();
  const next = outside(756, 473, last.kept);
  expect(next.engine.common).toEqual(last.engine.common);
  expect(next.session.clock.now).toBe(last.session.clock.now);
  expect(next.history.steps).toBe(0);
});
it('begins where one was last, in that universe', async () => {
  const a = outside(); a.m.menu!.goOn(); const u = a.engine.shelf.add({ name: 'Long night', seed: 20713, start: 'spiral' }); a.engine.session.obs.universeSeed = 20713; a.engine.entered = u.id; a.engine.session.camera.paDeg += 11; a.m.universe!.stamp();
  const b = outside(756, 473, a.kept); expect(b.engine.universe).toBe(20713); expect(b.row('go-on')).toMatchObject({ name: 'Continue' }); expect(b.row('go-on').text).toMatch(/^Long night, /); expect(b.engine.session.camera.paDeg).toBeCloseTo(a.engine.session.camera.paDeg, 9);
  a.kept.set('almagest.left', '{"view":{"hash":5}}'); expect(outside(756, 473, a.kept).row('go-on').name).toBe('Start'); await settled();
});
it('makes a universe and goes in; each page leads back to the line it came from', async () => {
  const { m, engine, row, press, draw } = outside(); press('row-universe'); expect(m.page!.id).toBe('universe'); draw(); m.esc(); expect(m.page).toMatchObject({ id: 'menu', row: 1 });
  press('row-universe'); m.choose(m.rows().findIndex(r => r.id === 'start-in')); press('more-start-in'); expect(row('start-in').text).toBe('Barred galaxy'); press('less-start-in'); expect(row('start-in').text).toBe('Spiral galaxy');
  press('row-name'); if (!m.typing) press('row-name'); m.typed('Autumn'); draw(); m.enter(); m.sure = ''; press('row-create'); if (!m.universe!.making) press('row-create'); expect(m.outside).toBe(true); expect(m.told!.text).toBe('Making Autumn'); m.menu!.goOn(); expect(m.outside).toBe(true); await settled(); expect(m.outside).toBe(false); expect(engine.shelf.list[0]!.name).toBe('Autumn');
  m.menu!.out(); press('row-settings'); expect(m.page!.id).toBe('settings'); const l = draw(); expect(l.zones.some(z => z.id.startsWith('mode-'))).toBe(false); press('row-about'); expect(m.page!.id).toBe('settings'); expect(m.tabs()[m.page!.tab]).toBe('About'); m.esc(); expect(m.page!.id).toBe('menu');
});
it('shows where a universe begins while one chooses, flies into that one, and brings the old view back', async () => {
  const r = outside(), { m, engine: e, press, clock, run } = r, asked: [number, string][] = []; let hold: ((x?: Error) => void) | null = null;
  Object.assign(r.session, { beginUniverse: (start: string) => { asked.push([e.universe, start]); return new Promise<void>((yes, no) => { hold = x => x ? no(x) : yes(); }); } });
  e.loadScene('two-suns'); run(3); m.menu!.out(); const was = JSON.stringify(e.left_()), steps = e.history.steps, wait = async (ms: number) => { clock.now += ms; m.tick(); await settled(); };
  press('row-universe'); m.rows(); m.universe!.draft!.seed = 20713; m.touch(); await wait(500); expect(asked).toEqual([]);
  // The choice has to rest: another one meanwhile begins the wait anew.
  m.universe!.draft!.start = 'barred'; m.touch(); await wait(600); expect(asked).toEqual([]); await wait(400); expect(asked).toEqual([[20713, 'barred']]); expect(m.outside).toBe(true);
  expect(m.menu!.rows()[0]!.text).toMatch(/^First, /); hold!(); await settled(); expect(e.adrift).toBe(true); expect(e.system).toBeFalsy(); m.touch(); await wait(2000); expect(asked).toHaveLength(1);
  // Left without making it: all as it was, and no step to undo.
  m.esc(); expect(m.page!.id).toBe('menu'); expect(e.universe).toBe(1); expect(rough(JSON.stringify(e.left_()))).toBe(rough(was)); expect(e.history.steps).toBe(steps);
  // Made: the one that stands there is flown into, and not asked for again.
  press('row-universe'); m.touch(); await wait(1000); expect(asked).toHaveLength(2); hold!(); await settled(); const goal = JSON.stringify(e.left_()); press('row-create'); if (!m.universe!.making) press('row-create'); await settled();
  expect(asked).toHaveLength(2); expect(m.outside).toBe(false); expect(e.trip).not.toBeNull(); expect(e.shelf.list[0]).toMatchObject({ seed: 20713, start: 'barred' }); for (let i = 0; i < 400 && e.trip; i++) run(.1); expect(JSON.stringify(e.session.camera)).toBe(goal);
  // None near: it says so, and the old view comes back.
  const at = e.saved().hash; m.menu!.out(); press('row-universe'); m.rows(); await wait(1000); hold!(new Error('Nothing like that within reach')); await settled(); expect(m.told!.text).toBe('No such galaxy near the middle. Try another start'); expect(m.outside).toBe(true); expect(e.universe).toBe(20713); await wait(3000); expect(asked).toHaveLength(3); m.esc(); m.esc(); for (let i = 0; i < 400 && e.trip; i++) run(.1); expect(e.saved().hash).toBe(at);
});
it('stands by the seed: another one by chance', () => {
  const { m, press, row, hold } = outside(); press('row-universe'); const seed = () => m.universe!.draft!.seed; expect(m.rows().map(r => r.id)).not.toContain('random'); m.rows(); let was = seed(); press('more-universe-seed'); expect(seed()).not.toBe(was);
  was = seed(); m.page!.row = 1; expect(row('universe-seed').name).toBe('Seed'); hold('ArrowRight'); expect(seed()).not.toBe(was);
});
it('leads into a picture, and shows the last one of each universe', async () => {
  const { m, engine, press } = outside(), view = engine.saved(), file = new Blob(['x']), seen: (Blob | null)[] = []; m.out.show = f => { seen.push(f); };
  engine.shelf.add({ name: 'Long night', seed: 20713, start: 'spiral' }); m.pictures = [{ ...view, id: 1, file, universe: 20713 }, { ...view, id: 2, file: new Blob(['y']) }];
  press('row-universes'); m.syncView(); expect(seen).toEqual([file]); m.move(1); m.syncView(); expect(seen).toEqual([file, null]);
  m.esc(); press('row-pictures'); expect(m.page!.id).toBe('places'); m.openPicture(m.pictures[1]!); expect(m.outside).toBe(false); await settled();
});
it('fits every size: nothing over the edge, and no two lines touch', () => {
  for (const [w, h, name] of [[756, 473, 'wide'], [260, 563, 'phone'], [563, 260, 'low'], [234, 506, 'small'], [378, 236, 'least']] as const) {
    const r = outside(w, h), { m, engine, shot } = r, view = engine.saved(), clear = (what: string) => {
      const l = shot(name + '-' + what), rows = l.zones.filter(z => z.id.startsWith('row-')); expect(rows.length, what).toBeGreaterThan(0);
      for (const a of l.zones) { expect(a.x >= 0 && a.x + a.w <= w && a.y >= 0 && a.y + a.h <= h, `${name} ${what}: ${a.id} at ${a.x},${a.y},${a.w},${a.h}`).toBe(true); }
      for (const a of rows) for (const b of l.zones) if (a !== b && b.id === 'line-stop') expect(a.y + a.h <= b.y || a.x >= b.x + b.w || b.x >= a.x + a.w, `${name} ${what}: ${a.id} over ${b.id}`).toBe(true);
    };
    clear('first'); m.menu!.goOn(); m.menu!.out(); clear('home'); m.open('universe', {}, true); m.universe!.draft = { name: 'Winter', seed: 819124411, words: '', start: 'elliptical' }; m.touch(); clear('new'); m.page!.row = 3; clear('start'); m.universe!.settings = new Set(['imagined', 'peoples']); m.touch(); clear('life'); m.esc();
    for (let i = 0; i < 14; i++) engine.shelf.add({ name: ['Long night', 'Autumn', 'A universe with a very long name for a line'][i % 3]!, seed: 100 + i, start: 'spiral', last: view }); m.open('universes', {}, true); clear('saved'); m.page!.row = m.rows().length - 1; clear('saved-end'); m.open('made', { slot: String(engine.shelf.list[1]!.id) }, true); clear('one'); m.esc(); m.esc();
    m.pictures = Array.from({ length: 7 }, (_, i) => ({ ...view, id: 7 - i, when: 1.7e12 + i })); for (const p of ['settings', 'places'] as const) { m.open(p, {}, true); clear(p); m.esc(); }
  }
});
