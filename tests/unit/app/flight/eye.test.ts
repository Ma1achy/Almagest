import { failed, succeeded } from '../../../../src/core/result';
import { workerFaults } from '../../../../src/core/workers/spawn';
import { expect, it } from 'vitest';
import { BareWorld } from '../../../../src/app/world';
import type { BareSession } from '../../../../src/session/index';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { UniversePage } from '../../../../src/ui/universe/page';

const SYSTEM = { seed: 101, mass: 1, age: 4.6, metals: 0, at: [.1, .2, .3], star: true };
const ROWS = [1, 0, 0, 0, 1, 0, 0, 0, 1];

function page(query = '', kept = new Map<string, string>()) {
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  const done: unknown[] = [], gone: string[] = [];
  const travel = {
    target: '', stars: {
      saved: null as null | object, ball: (id: string) => id === 'A1' || undefined,
      open(system: object) { travel.stars.saved = system; done.push('open'); },
    },
    choose(id: string) {
      if (id && !travel.stars.ball(id)) return failed({ kind: 'body', id, message: 'Choose a body in this system' });
      travel.target = id;
      return succeeded(undefined);
    },
    visitSaved(system: object) { travel.stars.open(system); return true; },
    place: () => ({ at: [5e10, 0, -2e3], rows: ROWS }),
    put(p: unknown) { done.push(p); },
  };
  const session = {
    obs: { universeSeed: Number(new URLSearchParams(query).get('seed') || 1) }, camera: { mode: 'orbit', azDeg: 10, inclDeg: 60, zoom: 1 } as Record<string, unknown>,
    clock: { now: 0n }, markDirty() {}, flat: undefined as unknown, travel: undefined as typeof travel | undefined,
    visit: async () => session.travel = travel, leave() { session.travel = undefined; }, saveOf: () => 0,
  };
  const world = new BareWorld(session as never as BareSession, new URLSearchParams(query), store, next => { gone.push(next); });
  const m = new Digicam(world, { store, sound() {}, download() {}, openFile() {} }, () => 0);
  m.menu = new MenuPage(m); m.universe = new UniversePage(m);
  const row = (id: string) => m.rows().find(r => r.id === id)!;
  return { m, world, session, travel, done, gone, kept, row };
}

it('keeps the clock and the free eye', () => {
  const kept = new Map<string, string>(), before = page('seed=7', kept);
  Object.assign(before.session.camera, { mode: 'fly', flyPos: [1, 2, 3], flyQuat: [0, 0, 1, 0], fovYDeg: 12 });
  before.session.clock.now = 123456789n;
  before.m.universe!.stamp();
  const after = page(before.world.shelf.left!.view.hash, kept);
  after.world.resume(new URLSearchParams(before.world.shelf.left!.view.hash));
  expect(after.session.camera).toMatchObject({ mode: 'fly', flyPos: [1, 2, 3], flyQuat: [0, 0, 1, 0], fovYDeg: 12 });
  expect(after.session.clock.now).toBe(123456789n);
});

it('keeps the star one was at and visits it again once the first picture stands', async () => {
  const kept = new Map<string, string>(), before = page('seed=7', kept);
  before.session.travel = before.travel;
  before.travel.stars.saved = SYSTEM; before.travel.target = 'A1';
  before.world.keep();
  const view = before.world.shelf.left!.view;
  const after = page(view.hash, kept);
  after.world.resume(new URLSearchParams(view.hash));
  after.world.step(.01);
  expect(after.done).toEqual([]);
  expect(new URLSearchParams(after.world.saved().hash).get('eye')).toBe(new URLSearchParams(view.hash).get('eye'));
  after.session.flat = { answer: {} };
  after.world.step(.01);
  await new Promise(done => setTimeout(done, 0));
  expect(after.done).toEqual(['open', { at: [5e10, 0, -2e3], rows: ROWS }]);
  expect([after.travel.stars.saved, after.travel.target]).toMatchObject([{ seed: 101 }, 'A1']);
});

it('a copy opened beside the save it was made from keeps its own place, and changes go by the save one is in', () => {
  const kept = new Map<string, string>(), p = page('seed=7', kept);
  const a = p.world.shelf.add({ name: 'A', seed: 7, start: 'spiral' });
  p.world.entered = a.id;
  p.session.camera.azDeg = 20;
  p.world.keep();
  const b = p.world.shelf.add({ ...a, name: 'B' });
  p.session.camera.azDeg = 80;
  p.m.menu!.out(); p.m.menu!.goOn();
  p.m.open('made', { slot: String(b.id) }, true); p.row('enter').run!();
  expect(p.session.saveOf()).toBe(b.id);
  expect(p.session.camera.azDeg).toBe(20);
  expect(new URLSearchParams(p.world.shelf.of(a.id)!.last!.hash).get('eye')).toContain('"azDeg":80');
});

it('on the way to another universe nothing of the old view is written into the new save', () => {
  const p = page('seed=7'), b = p.world.shelf.add({ name: 'B', seed: 8, start: 'spiral' });
  p.world.enter(b.id);
  expect(p.gone).toEqual([`seed=8&save=${b.id}`]);
  expect(p.world.leaving).toBe(true);
  p.m.universe!.stamp();
  expect(p.world.shelf.of(b.id)!.last).toBeUndefined();
});

it('what an address says of the eye is held to its kind', () => {
  const p = page('seed=7');
  p.world.resume(new URLSearchParams({ time: 'soon', eye: JSON.stringify({ camera: { mode: 'sideways', azDeg: '3', inclDeg: 5, flyPos: [1, null, 2] }, star: { system: { seed: 'x' } } }) }));
  expect(p.session.camera).toEqual({ mode: 'orbit', azDeg: 10, inclDeg: 5, zoom: 1, place: undefined });
  expect(p.session.clock.now).toBe(0n);
  p.world.resume(new URLSearchParams({ eye: '{' }));
  expect(p.session.camera.inclDeg).toBe(5);
});

it('on the way to another galaxy of the same universe the old view is not written into the save one goes to', () => {
  const p = page('seed=7'), last = { hash: 'seed=7&at=9%2F0%2F0%2F0%2F1&time=0', universe: 7, moment: '0', name: 'x', when: 1 };
  const b = p.world.shelf.add({ name: 'B', seed: 7, start: 'spiral', last });
  p.world.enter(b.id);
  expect(p.gone).toHaveLength(1);
  p.m.universe!.stamp();
  expect(p.world.shelf.of(b.id)!.last).toEqual(last);
});

it('reports malformed saved time and keeps the previous clock', () => {
  const { world, session } = page();
  session.clock.now = 50n;
  world.resume(new URLSearchParams('time=broken'));
  expect(session.clock.now).toBe(50n);
  expect(workerFaults).toContain('The saved time is outside the universe clock');
});
