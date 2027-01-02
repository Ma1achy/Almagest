import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { arrivesHome } from '../../../../src/app/destination';
import { BareWorld } from '../../../../src/app/world';
import type { BareSession } from '../../../../src/session/index';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { paint } from '../../../../src/ui/drawing/paint';
import { Dots } from '../../../../src/engine/render/glyphs/screen';
import { UniversePage } from '../../../../src/ui/universe/page';

function page(query = '', kept = new Map<string, string>()) {
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); } };
  const camera = { mode: 'orbit', azDeg: 10, inclDeg: 60, zoom: 1 };
  const session = { obs: { universeSeed: Number(new URLSearchParams(query).get('seed') || 1) }, camera, clock: { now: 0n }, markDirty() {} } as never as BareSession;
  const gone: string[] = [];
  const world = new BareWorld(session, new URLSearchParams(query), store, next => { gone.push(next); });
  const m = new Digicam(world, { store, sound() {}, download() {}, openFile() {} }, () => 0);
  m.menu = new MenuPage(m); m.universe = new UniversePage(m);
  const dots = new Dots(720, 450);
  const draw = () => paint(dots, m);
  const row = (id: string) => m.rows().find(r => r.id === id)!;
  return { m, world, camera, gone, kept, draw, row };
}

it('opens on the title with what is not in yet said and held, and leaves it by Start', () => {
  const p = page();
  p.m.menu!.begin(); p.draw();
  expect(p.m.outside).toBe(true);
  expect(p.m.rows().map(r => r.name)).toEqual(['Start', 'New universe', 'Universes', 'Pictures', 'Settings', 'About']);
  expect(p.row('settings')).toMatchObject({ text: 'Not in yet', held: true });
  p.row('go-on').run!();
  expect(p.m.outside).toBe(false);
});

it('turns the view behind the title and puts it back', () => {
  const p = page();
  p.m.menu!.begin(); p.world.step(1);
  expect(p.camera.azDeg).toBeGreaterThan(10);
  p.row('go-on').run!();
  expect(p.camera.azDeg).toBe(10);
});

it('makes a universe of the typed seed, keeps it in the list and goes there', () => {
  const p = page();
  p.m.menu!.begin(); p.m.open('universe', {}, true); p.draw();
  expect(p.row('start-in')).toMatchObject({ text: 'Spiral galaxy' });
  expect(p.row('start-in').held).toBeFalsy();
  p.row('universe-seed').type!('20713'); p.m.touch(); p.row('create').run!();
  expect(p.world.shelf.list.map(u => [u.seed, u.name])).toEqual([[20713, 'Universe 20713']]);
  expect(p.gone).toEqual([`seed=20713&save=${p.world.shelf.list[0]!.id}`]);
});

it('comes home to Earth in the first universe, from the bare address and from the list, and in no other', () => {
  const open = (slot: number, kept = new Map<string, string>()) => {
    const p = page('seed=7', kept);
    p.m.menu!.begin(); p.m.open('made', { slot: String(slot) }, true); p.row('enter').run!();
    return new URLSearchParams(p.gone[0]);
  };
  expect(arrivesHome(new URLSearchParams())).toBe(true);
  const first = open(0);
  expect(first.get('seed')).toBe('1');
  expect(arrivesHome(first)).toBe(true);
  const kept = new Map<string, string>(), plain = valueOf(page('', kept).world.shelf.add({ name: 'Plain', seed: 1, start: 'spiral' }));
  expect(arrivesHome(open(plain.id, kept))).toBe(false);
  expect(arrivesHome(new URLSearchParams('seed=1&how=laid-records.realSky=1'))).toBe(false);
});

it('opens a kept universe under its own save', () => {
  const kept = new Map<string, string>(), first = page('', kept);
  valueOf(first.world.shelf.add({ name: 'Autumn', seed: 7, start: 'spiral' }));
  valueOf(first.world.shelf.add({ name: 'Autumn 2', seed: 7, start: 'spiral' }));
  const p = page('', kept), copy = p.world.shelf.list[0]!;
  p.m.menu!.begin(); p.m.open('made', { slot: String(copy.id) }, true); p.row('enter').run!();
  expect(p.gone).toEqual([`seed=7&save=${copy.id}`]);
  expect(page(p.gone[0], kept).world.madeHere()!.name).toBe('Autumn 2');
});

it('continues where the page was left', () => {
  const kept = new Map<string, string>(), before = page('seed=7', kept);
  before.camera.azDeg = 33; before.m.universe!.stamp();
  const left = before.world.shelf.left!.view.hash, after = page(left, kept);
  after.camera.azDeg = 0; after.m.menu!.begin();
  expect(after.row('go-on').name).toBe('Continue');
  expect(after.camera.azDeg).toBe(33);
  expect(after.gone).toEqual([]);
});
