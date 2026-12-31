import { succeeded } from '../../../../../src/core/result';
import { expect, it, vi } from 'vitest';
import { cameraFocalPx, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { Hosts, type FlatFrame, type Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { showFrame } from '../../../../../src/engine/render/frame/show';
import type { Cell, View, World, WorldLevel } from '../../../../../src/engine/render/level/world';
import { filmMoment, SECOND, UniverseClock } from '../../../../../src/universe/time/clock';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';

function view(): View {
  return { time: SECOND, address: 'home', camera: defaultCamera(320, 240), frames: flightFrames(1) };
}
const limits = { budget: 2, errorPx: 1 };

function world(log: string[]): World {
  const parent: WorldLevel<Cell> = {
    here(cell, eye) {
      log.push('ask ' + cell.address);
      expect(eye.at.cell).toHaveLength(3);
      return [{ address: 'whole' }];
    },
    size() { return { radiusM: 3, errorM: 1, distanceM: 1 }; },
    children() { log.push('choose'); return ['pieces']; },
    flat() { log.push('coarse'); },
  };
  const pieces: WorldLevel<Cell> = {
    here: () => [{ address: 'far' }, { address: 'near' }],
    size: item => ({ radiusM: 1, errorM: 0, distanceM: item.address === 'near' ? 1 : 2 }),
    children: () => [],
    flat(item, eye, out) {
      log.push('make ' + item.address);
      if (item.address === 'far') return [item.address];
      out.mark(out.space(eye.frames.scene), Number(eye.time / SECOND), 0, 0, 0xffffffff, 1);
    },
  };
  return { roots: ['parent'], levels: { parent, pieces } };
}

function host(log: string[]): Host<FlatFrame> {
  return {
    name: 'flat', needs: ['scene'],
    prepare: () => { log.push('place'); return true; },
    draw: () => { log.push('draw'); return true; },
    get bytes() { log.push('count'); return 48; },
    chipMs: null, destroy: () => log.push('release'),
  };
}

it('follows the frame order across the worker boundary and names late work', () => {
  const log: string[] = [], input = view(), scene = new FlatScene(), hosts = new Hosts<FlatFrame>();
  const camera = input.camera;
  Object.defineProperties(input, {
    time: { get: () => { if (!log.length) log.push('clock'); return SECOND; } },
    camera: { get: () => { if (log.length === 1) log.push('eye'); return camera; } },
  });
  hosts.add(host(log));
  const reading = makeFrame(world(log), input, limits, scene);
  expect(showFrame(hosts, { ...input, scene, force: false }, reading)).toBe(true);
  expect(log).toEqual(['clock', 'eye', 'ask home', 'choose', 'make near', 'make far', 'place', 'draw', 'count']);
  expect(reading.late).toEqual(['pieces far']);
  expect(reading).toMatchObject({ asked: 3, over: 0, bytes: 48, hostBytes: 48, drawn: true });
  expect(reading.choices.map(x => x.address)).toEqual(['near', 'far']);
  expect(Object.keys(reading.ms)).toEqual(['clock', 'eye', 'ask', 'choose', 'make', 'place', 'draw', 'count']);
  expect(Object.values(reading.ms).every(ms => ms >= 0)).toBe(true);
});

it('keeps a whole parent below the error threshold or if its children do not fit together', () => {
  const input = view(), source = world([]), scene = new FlatScene();
  const full = makeFrame(source, input, { budget: 1, errorPx: 1 }, scene);
  expect(full.over).toBe(2);
  expect(full.choices.map(c => c.address)).toEqual(['whole']);
  const coarse = makeFrame(source, input, { budget: 2, errorPx: cameraFocalPx(input.camera) }, scene);
  expect(coarse.over).toBe(0);
  expect(coarse.choices).toEqual(full.choices);
});

it('returns to the very same frame after another address, eye and clock', () => {
  const scene = new FlatScene(), input = view(), source = world([]), clock = new UniverseClock();
  function record() {
    const { choices, bytes, eye } = makeFrame(source, { ...input, time: clock.now }, limits, scene);
    return { choices, bytes, at: eye.at, words: scene.marks.words.slice(0, scene.marks.count * scene.marks.stride) };
  }
  clock.now = filmMoment(0n, 4, .25);
  const direct = record();
  input.address = 'away';
  input.camera.orbitDistance = 32;
  clock.pass(3, 1);
  expect(record()).not.toEqual(direct);
  input.address = 'home';
  input.camera = defaultCamera(320, 240);
  clock.pass(3, -1);
  expect(record()).toEqual(direct);
});

it('hears a failed level, discards its partial rows and continues the others', () => {
  const source = world([]), scene = new FlatScene();
  const broken: WorldLevel<Cell> = {
    here: () => [{ address: 'bad' }],
    size: () => ({ radiusM: 1, distanceM: 0, errorM: 0 }),
    children: () => [],
    flat(_, eye, out) {
      for (let i = 0; i < 20; i++) out.mark(out.space(eye.frames.scene), i, 8, 9, 1, 1);
      throw Error('ruined');
    },
  };
  const absent = { ...broken, here: () => { throw Error('lost'); } };
  const reading = makeFrame({ roots: ['absent', 'broken', 'parent'], levels: { ...source.levels, broken, absent } },
    view(), { ...limits, budget: 3 }, scene);
  expect(reading.faults).toEqual(['absent home — lost', 'broken bad — ruined']);
  expect(scene.marks.count).toBe(1);
  expect(scene.marks.floats[0]).toBe(1);
  expect(reading.bytes).toBe(scene.marks.bytes);
  const page = new FlatScene();
  page.marks.apply(scene.marks.take()!);
  expect(page.marks.count).toBe(1);
  expect(page.marks.floats[0]).toBe(1);
  expect(reading.late).toEqual(['pieces far']);
});

it('never loads a disabled guest, prepares the whole list before drawing and releases in reverse order', async () => {
  const log: string[] = [], hosts = new Hosts<FlatFrame>();
  const off = vi.fn(async () => succeeded(host(log)));
  await hosts.open([{ name: 'film', load: off }, { name: 'flat', load: async () => succeeded(host(log)) }], new Set(['flat']));
  hosts.add({ ...host([]), name: 'point', prepare() { log.push('point'); return false; }, destroy() { log.push('drop point'); } });
  showFrame(hosts, { ...view(), scene: new FlatScene(), force: false });
  hosts.destroy();
  expect(log).toEqual(['place', 'point', 'draw', 'count', 'drop point', 'release']);
  expect(off).not.toHaveBeenCalled();
  expect(hosts.readings).toHaveLength(0);
});

it('releases a host that finished loading after its device left', async () => {
  const hosts = new Hosts<FlatFrame>(), log: string[] = [];
  const opening = hosts.open([{ name: 'flat', load: async () => succeeded(host(log)) }], new Set(['flat']));
  hosts.destroy();
  await opening;
  expect(log).toEqual(['release']);
  expect(hosts.readings).toEqual([]);
});

it('releases preceding hosts when a later canvas refuses to open', async () => {
  const hosts = new Hosts<FlatFrame>(), log: string[] = [];
  const error = { kind: 'canvas', message: 'missing' } as const;
  const result = await hosts.open([
    { name: 'flat', load: async () => succeeded(host(log)) },
    { name: 'film', load: async () => ({ ok: false, error }) },
  ], new Set(['flat', 'film']));
  expect(result).toEqual({ ok: false, error });
  expect(log).toEqual(['release']);
  expect(hosts.readings).toEqual([]);
});
