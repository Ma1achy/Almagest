import { describe, expect, it } from 'vitest';
import { cameraEye, cameraRotationMatrix } from '../../../src/rosse-core/camera';
import { ACTIONS, Bindings } from '../../../src/ui/actions';
import { Dots, fit, measure } from '../../../src/ui/screen';
import { height, umAt } from '../../../src/ui/paint';
import { dotSize } from '../../../src/ui/hands';
import { Pads, stick, SLOTS } from '../../../src/ui/pads';
import { between, dot, facing, flight, len, type Rows, type V3 } from '../../../src/ui/travel';
import * as say from '../../../src/ui/say';
import { rig } from './rig';

const rows = (c: Parameters<typeof cameraRotationMatrix>[0]): Rows => { const r = cameraRotationMatrix(c); return [0, 3, 6].map(k => [r[k]!, r[k + 1]!, r[k + 2]!]) as Rows; };

describe('the eye', () => {
  it('flies down to the ground, stands there, walks and stays on it', () => {
    const { engine, run } = rig();
    engine.loadScene('two-suns'); engine.land(); run(20);
    const w = engine.sphere('world')!, h = () => engine.over(w).height;
    expect(engine.mode).toBe('walk'); expect(h()).toBeCloseTo(1.7, 2);
    const from = engine.over(w); run(10, { forward: 1 }); const to = engine.over(w);
    const way = Math.hypot(to.lat - from.lat, (to.lon - from.lon) * Math.cos(from.lat * Math.PI / 180)) * Math.PI / 180 * w.radiusM;
    expect(h()).toBeCloseTo(1.7, 2); expect(way).toBeGreaterThan(12); expect(way).toBeLessThan(15);
    // Upright: no roll against the ground's up.
    expect(Math.abs(dot(engine.axes()[0], engine.up()))).toBeLessThan(1e-6);
  });
  it('turns the way the drag goes, in the galaxy and by a star', () => {
    const { engine, session, run } = rig();
    engine.loadScene('two-suns'); engine.land(); run(20);
    let before = rows(session.camera); engine.look(100, 0);
    expect(dot(rows(session.camera)[2], before[0]), 'right').toBeLessThan(0);
    before = rows(session.camera); engine.look(0, 60);
    expect(dot(rows(session.camera)[2], before[1]), 'down').toBeLessThan(0);
    engine.loadScene('spiral'); engine.setMode('fly'); before = rows(session.camera); engine.look(100, 0); run(.05);
    expect(dot(rows(session.camera)[2], before[0]), 'right among stars').toBeLessThan(0);
  });
  it('comes back from the map to exactly where it stood', () => {
    const { engine, session, run } = rig();
    engine.loadScene('two-suns'); engine.land(); run(20);
    const was = structuredClone(session.camera); engine.openMap(); run(20);
    expect(engine.mapped).toBe(true); expect(engine.over(engine.sphere('world')!).height).toBeGreaterThan(1e6);
    engine.toStep(1); run(20); engine.closeMap(); run(20);
    expect(engine.mapped).toBe(false); expect(engine.mode).toBe('walk'); expect(session.camera.flyPos).toEqual(was.flyPos); expect(session.camera.place).toEqual(was.place); expect(session.camera.flyQuat).toEqual(was.flyQuat);
    engine.loadScene('spiral'); const eye = [...cameraEye(session.camera)]; engine.openMap(); run(20); engine.closeMap(); run(20); expect(cameraEye(session.camera)).toEqual(eye); expect(session.camera.mode).toBe('orbit');
  });
  it('goes to a moon and out to the galaxy', () => {
    const { engine, run } = rig();
    engine.loadScene('two-suns'); engine.go('moon'); run(20); expect(engine.name()).toBe('Moon');
    engine.go('galaxy'); run(20); expect(engine.system).toBeNull(); expect(engine.mode).toBe('orbit');
  });
  it('keeps a place and opens it again, with its time', async () => {
    const { engine, session, run } = rig();
    engine.loadScene('two-suns'); engine.land(); run(20); engine.toDate(Date.UTC(2030, 5, 1));
    const w = engine.sphere('world')!, was = engine.over(w), kept = JSON.parse(JSON.stringify(engine.saved())), date = engine.time().text;
    engine.loadScene('barred'); expect(engine.system).toBeNull(); expect(engine.restore(kept)).toBe(true);
    const now = engine.over(engine.sphere('world')!); expect(now.lat).toBeCloseTo(was.lat, 6); expect(now.lon).toBeCloseTo(was.lon, 6); expect(now.height).toBeCloseTo(was.height, 2); expect(engine.time().text).toBe(date);
    expect(engine.restore({ ...kept, hash: '#state=x' })).toBe(false); expect(engine.restore({ ...kept, moment: 'soon' })).toBe(false); expect(session.obs).toBeTruthy();
  });
  it('undoes a change, a scene and a flight into it', () => {
    const { engine, session, history, m } = rig();
    m.attach(engine); const bar = session.params.bar; m.act('make'); m.tab(0, 0); const i = m.rows().findIndex(r => r.id === 'bar'); m.choose(i); m.press('right');
    expect(session.params.bar).toBeGreaterThan(bar); expect(engine.changes().map(c => c.control.id)).toEqual(['bar']);
    m.undo(); expect(session.params.bar).toBe(bar); engine.loadScene('two-suns'); history.undo(); expect(engine.system).toBeNull(); history.redo(); expect(engine.system).not.toBeNull();
  });
});

describe('flights', () => {
  it('begin and end where they should, without a jump', () => {
    const from = { at: [0, 0, 5e20] as V3, rows: facing([0, 0, -1], [0, 1, 0]) }, to = { at: [6.4e6 + 2, 0, 0] as V3, rows: facing([0, 1, .1], [1, 0, 0]) }, f = flight(from, to, { centre: [0, 0, 0], radius: 6.4e6 }, 2);
    expect(f.at(0)).toBe(from); expect(f.at(1)).toBe(to); let last = f.at(0);
    for (let i = 1; i <= 600; i++) { const p = f.at(i / 600), h = (x: V3) => len(x) - 6.4e6; expect(h(p.at)).toBeGreaterThan(1); expect(Math.abs(Math.log(h(p.at) / h(last.at)))).toBeLessThan(.4); expect(dot(p.rows[2], last.rows[2])).toBeGreaterThan(Math.cos(.12)); last = p; }
  });
  it('turn by the shortest way', () => { const a = facing([1, 0, 0], [0, 0, 1]), b = facing([-1, .001, 0], [0, 0, 1]), h = between(a, b, .5); for (const r of h) expect(len(r)).toBeCloseTo(1, 9); between(a, b, 0).flat().forEach((v, i) => expect(v).toBeCloseTo(a.flat()[i]!, 6)); });
});

describe('keys', () => {
  it('mean one thing each, on the keyboard and on a pad', () => { const b = new Bindings(); for (const a of ACTIONS) for (const h of ['key', 'pad'] as const) if (b.of(a.id, h)) expect(b.clash(a.id, b.of(a.id, h), h).map(x => x.id), a.id).toEqual([]); });
  it('swap, reset and are remembered', () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } }, b = new Bindings(store);
    expect(b.clash('map', 'KeyL').map(a => a.id)).toEqual(['light']); b.bind('map', 'KeyL'); expect([b.of('map'), b.of('light')]).toEqual(['KeyL', 'KeyM']);
    expect(new Bindings(store).of('light')).toBe('KeyM'); b.reset('map'); expect([b.of('map'), b.of('light')]).toEqual(['KeyM', 'KeyL']); kept.set('almagest.keys', '{"map":{"key":3},'); expect(new Bindings(store).of('map')).toBe('KeyM');
  });
  it('a pad reaches everything it is given', () => {
    const { m, engine } = rig(), down = new Set<string>(), pad = { mapping: 'standard', axes: [0, 0, 0, 0], get buttons() { return SLOTS.map(s => ({ pressed: down.has(s), value: down.has(s) ? 1 : 0 })); } }, p = new Pads(m, () => [pad]); let t = 0;
    const hit = (...s: string[]) => { for (const x of s) { down.add(x); p.poll(t += 20); } for (const x of s.reverse()) { down.delete(x); p.poll(t += 20); } };
    m.attach(engine); hit('south'); expect(m.awake).toBe(true); hit('l1', 'south'); expect(m.page?.id).toBe('find'); hit('east'); expect(m.page).toBeNull(); hit('l1', 'east'); expect(engine.mapped).toBe(true);
    pad.axes = [0, -1, 0, 0]; p.poll(t += 20); expect(p.move[1]).toBeCloseTo(-1); expect(stick(.1, .05, .15)).toEqual([0, 0]);
  });
});

describe('words and dots', () => {
  it('say lengths, times and light as people do', () => {
    expect([1.7, 1800, 3.84e8, 2.5e11, 9.46e20].map(say.length)).toEqual(['1.7 m', '1.8 km', '384,000 km', '1.67 AU', '100,000 light years']);
    expect([5.5e-1, .001, 21e4, 5, 1e-6].map(say.wavelength)).toEqual(['550 nm', '1 nm', '21 cm', '5 µm', '1 pm']); expect(say.region(.55)).toBe('Visible'); expect(say.duration(1 / 60)).toBe('1/60 s');
  });
  it('fit what they are given', () => { expect(measure(fit('A very long name indeed', 60))).toBeLessThanOrEqual(60); expect(fit('Short', 60)).toBe('Short'); });
  it('stand for whole pixels on every screen', () => { expect(dotSize(1440, 900, 1)).toBe(2); expect(dotSize(1512, 945, 2)).toBe(4); expect(dotSize(390, 844, 3)).toBe(5); });
  it('are all cleared again', () => { const d = new Dots(80, 40); d.text('Almagest', 3, 3); d.line(-500, 5, 9000, 30, 0xffffffff); d.finish(); d.clear(); expect(d.data.some(Boolean)).toBe(false); expect(d.span()).toBeNull(); });
  it('the gauge reads both ways', () => { for (const um of [1e7, 210, 2.2, .55, .3, .001, 1e-8]) expect(umAt(height(um)) / um).toBeCloseTo(1, 6); });
});
