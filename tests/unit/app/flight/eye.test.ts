import { scheduler } from 'node:timers/promises';
import { valueOf } from '../../names/value';
import { failed, succeeded } from '../../../../src/core/result';
import { workerFaults } from '../../../../src/core/workers/spawn';
import { expect, it } from 'vitest';
import { placeAgain } from '../../../../src/app/again';
import { openingSaves, worldDestination, worldQuery } from '../../../../src/app/destination';
import { BareWorld } from '../../../../src/app/world';
import { cameraRowsFromQuaternion } from '../../../../src/engine/render/camera/flight/orientation';
import type { BareSession } from '../../../../src/session/index';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { UniversePage } from '../../../../src/ui/universe/page';
import { SHELF } from '../../../../src/ui/universe/shelf';

const SYSTEM = { seed: 101, mass: 1, age: 4.6, metals: 0, at: [.1, .2, .3], star: true };
const QUAT_LENGTH = Math.hypot(1, 2, 3, 4);
const ROWS = Array.from(cameraRowsFromQuaternion([1 / QUAT_LENGTH, 2 / QUAT_LENGTH, 3 / QUAT_LENGTH, 4 / QUAT_LENGTH]));

function page(query = '', kept = new Map<string, string>()) {
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  const done: unknown[] = [], gone: string[] = [];
  const travel = {
    target: '', stars: {
      focus: { design: undefined },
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
  await scheduler.yield();
  expect(after.done).toEqual(['open', { at: [5e10, 0, -2e3], rows: ROWS }]);
  expect([after.travel.stars.saved, after.travel.target]).toMatchObject([{ seed: 101 }, 'A1']);
});

it('a copy opened beside the save it was made from keeps its own place, and changes go by the save one is in', () => {
  const kept = new Map<string, string>(), p = page('seed=7', kept);
  const a = valueOf(p.world.shelf.add({ name: 'A', seed: 7, start: 'spiral' }));
  p.world.entered = a.id;
  p.session.camera.azDeg = 20;
  p.world.keep();
  const b = valueOf(p.world.shelf.add({ ...a, name: 'B' }));
  p.session.camera.azDeg = 80;
  p.m.menu!.out(); p.m.menu!.goOn();
  p.m.open('made', { slot: String(b.id) }, true); p.row('enter').run!();
  expect(p.session.saveOf()).toBe(b.id);
  expect(p.session.camera.azDeg).toBe(20);
  expect(new URLSearchParams(p.world.shelf.of(a.id)!.last!.hash).get('eye')).toContain('"azDeg":80');
});

it('on the way to another universe nothing of the old view is written into the new save', () => {
  const p = page('seed=7'), b = valueOf(p.world.shelf.add({ name: 'B', seed: 8, start: 'spiral' }));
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
  const b = valueOf(p.world.shelf.add({ name: 'B', seed: 7, start: 'spiral', last }));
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

it('reopens a same-seed save when its laws or starting place differ', () => {
  const p = page('seed=7');
  const last = p.world.saved();
  const made = valueOf(p.world.shelf.add({ name: 'Void', seed: 7, start: 'void', planets: 0, last }));
  p.world.enter(made.id);
  expect(p.gone).toHaveLength(1);
  const next = new URLSearchParams(p.gone[0]);
  expect(next.get('start')).toBe('void');
  expect(next.get('how')).toBe('planets=0');
});

it('keeps the slot in the view and gives an explicit time precedence over the last saved view', () => {
  const before = page('seed=7');
  const made = valueOf(before.world.shelf.add({ name: 'A', seed: 7, start: 'spiral' }));
  before.world.entered = made.id;
  before.session.clock.now = 30n;
  before.world.keep();
  const query = new URLSearchParams(before.world.shelf.left!.view.hash);
  query.set('time', '55');
  const after = page(query.toString(), before.kept);
  after.world.resume(query);
  expect({ slot: after.session.saveOf(), time: after.session.clock.now, redirects: after.gone })
    .toEqual({ slot: made.id, time: 55n, redirects: [] });
});

it('honours an explicit view over the saved view for the same slot', () => {
  const before = page('seed=7&at=old');
  const made = valueOf(before.world.shelf.add({ name: 'A', seed: 7, start: 'spiral' }));
  before.world.entered = made.id;
  before.world.keep();
  const next = page(`seed=7&save=${made.id}&at=new&time=55`, before.kept);
  next.world.resume(new URLSearchParams(`seed=7&save=${made.id}&at=new&time=55`));
  expect(next.gone).toEqual([]);
  expect(next.session.clock.now).toBe(55n);
});

it('uses the left slot for an older view with no slot in its hash', () => {
  const { world } = page('seed=7');
  const made = valueOf(world.shelf.add({ name: 'A', seed: 7, start: 'spiral' }));
  valueOf(world.shelf.leave({ made: made.id, view: world.saved() }));
  expect(worldQuery('', world.shelf).get('save')).toBe(String(made.id));
});

it('opens a saved address, time and eye with the same recipe the shelf shows', () => {
  const eye = JSON.stringify({ camera: { azDeg: 45 } });
  const hash = new URLSearchParams({ at: 'kept', time: '42', eye }).toString();
  const kept = new Map([[SHELF, JSON.stringify([
    { id: 1, name: 'First', seed: 8 },
    { format: 999, id: 2, name: 'Newer', seed: 8 },
    { name: 'Old', seed: 7, start: 'barred', gas: 0.5, last: { hash, moment: '42' } },
  ])]]);
  const { world } = page('', kept), store = { getItem: (key: string) => kept.get(key) ?? null };
  const { shelf: headers } = openingSaves('?save=2', store);
  const query = worldQuery('?save=2', headers);
  expect(Object.fromEntries(query)).toEqual({ save: '2', at: 'kept', time: '42', eye });
  expect(valueOf(worldDestination(query, headers))).toMatchObject({ at: 'kept', seed: 7, start: 'barred', how: { gas: 0.5 } });
  expect(valueOf(worldDestination(query, headers))).toEqual(valueOf(worldDestination(query, world.shelf)));
});

it('stands again where its visitor was when the page is loaded again, in the same universe alone', () => {
  const hash = new URLSearchParams({ seed: '7', at: 'later', time: '9', eye: '{}', how: 'gas=0.5' }).toString(), left = { made: 0, view: { hash, universe: 7, moment: '9', name: 'x', when: 1 } };
  const again = (search: string, made = 0) => Object.fromEntries(placeAgain(new URLSearchParams(search), { ...left, made }));
  expect(again('seed=7&how=gas=0.5&view=plain&home=1&at=old&time=1')).toEqual({ seed: '7', how: 'gas=0.5', view: 'plain', at: 'later', time: '9', eye: '{}' });
  expect(again('seed=7')).toEqual({ seed: '7' });
  expect(again('seed=8&how=gas=0.5')).toEqual({ seed: '8', how: 'gas=0.5' });
  expect(again('save=3', 3)).toMatchObject({ save: '3', at: 'later' });
  expect(again('save=3', 4)).toEqual({ save: '3' });
  expect(placeAgain(new URLSearchParams('seed=7'), null).toString()).toBe('seed=7');
});
