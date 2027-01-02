import { afterEach, expect, it, vi } from 'vitest';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { PicturePart } from '../../../../../src/engine/render/frame/guests';
import type { FlatFrame, HostName } from '../../../../../src/engine/render/frame/hosts';
import { PictureHosts } from '../../../../../src/engine/render/frame/picture-hosts';
import { BareRenderer } from '../../../../../src/engine/render/frame/render.gpu';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { Lease, type GpuContext } from '../../../../../src/engine/render/gpu/context.gpu';
import type { Plug } from '../../../../../src/session/plug/contract';
import { picturesOf } from '../../../../../src/session/plug/pictures';
import { BareSelection } from '../../../../../src/session/selection';
import { changeWorldView, type WorldView } from '../../../../../src/session/inquiry/world-view.dev';
import inspection from '../../../../../src/session/inquiry/plug';
import { NONE } from '../../../../../src/universe/common';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../session/device';
import { openWeb } from '../web/open';
import { sessionFor } from './session';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function visit(parts: () => readonly PicturePart[] = () => picturesOf(planned, { seed: 1, how: NONE })) {
  const sim = simulated(), lease = new Lease(sim.device, 0, vi.fn());
  const gpu = { lease, submitted: vi.fn() } as unknown as GpuContext;
  const pictures = new PictureHosts({ pictures: async () => parts(), worker: () => new Worker('test'), learn: vi.fn() });
  const frames = flightFrames(1), camera = defaultCamera(320, 240), scene = new FlatScene();
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n },
    { budget: 1, errorPx: 1 }, scene);
  scene.line(scene.space(frames.scene), [0, 0, 0], [1, 0, 0], 0xffffffff);
  return { ...sim, lease, pictures, reading, drawFrame: () => pictures.flat!.draw(scene, camera, frames, false, 1, reading),
    open: () => pictures.open(lease, gpu, sim.canvas) };
}

function plug(host: HostName, log: string[], paint: (frame: FlatFrame) => void): Plug {
  return { id: 'test-' + host, name: host, ticket: 'frame',
    picture: { host, open: async () => {
      log.push('open ' + host);
      return { name: host, needs: ['scene'], bytes: 12, chipMs: null,
        prepare() { log.push('prepare ' + host); return true; },
        draw(frame) { log.push('draw ' + host); paint(frame); return true; },
        destroy() { log.push('release ' + host); } };
    } } };
}

let planned: readonly Plug[] = [];
async function planted(cards: Plug[], run: () => Promise<void>) {
  planned = cards;
  try { await run(); } finally { planned = []; }
}

it('opens the page renderer even when earlier parts carry a stage constructor', async () => {
  const { device, canvas } = simulated(), lease = new Lease(device, 0, vi.fn());
  const { gpu } = sessionFor(1, defaultCamera());
  const stage = vi.fn();
  class StageRenderer extends BareRenderer {
    constructor(...args: ConstructorParameters<typeof BareRenderer>) { super(...args); stage(); }
  }
  const parts = { worker: () => new Worker('test'), learn: vi.fn(), Renderer: StageRenderer };
  const pictures = new PictureHosts(parts);
  expect((await pictures.open(lease, gpu, canvas)).ok).toBe(true);
  expect(pictures.flat).toBeInstanceOf(BareRenderer);
  expect(stage).not.toHaveBeenCalled();
  pictures.destroy();
});

it('clears a resolved surface error on the held reading without another worker message', async () => {
  const { open, pictures, reading, drawFrame } = visit();
  await planted([plug('surface', [], () => {})], async () => {
    expect((await open()).ok).toBe(true);
    reading.faults.push('Surface recipe not in yet');
    await drawFrame();
    expect(pictures.flat!.numbers.error).toBe('Surface recipe not in yet');
    reading.faults.pop();
    await drawFrame();
    expect(pictures.flat!.numbers.error).toBe('');
    pictures.destroy();
  });
});

it('opens picture plugs in depth order and draws the overlays last in the same pass', async () => {
  const { open, pictures, drawFrame, reading, encoder, submit, draw } = visit();
  const log: string[] = [];
  const names = ['body', 'surface', 'point', 'volume'] as const;
  const plugs = [...names].reverse().map(name => plug(name, log, frame => {
    expect(frame.reading).toBe(reading);
    expect(frame.pass).toBe(encoder.beginRenderPass.mock.results[0]!.value);
    frame.pass!.draw(3);
  }));
  await planted(plugs, async () => {
    expect(await open()).toEqual({ ok: true, value: undefined });
    await drawFrame();
    expect(log).toEqual(['open', 'prepare', 'draw'].flatMap(step => names.map(name => step + ' ' + name)));
    expect(draw.mock.calls).toEqual([[3], [3], [3], [3], [2]]);
    expect(encoder.beginRenderPass).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledOnce();
    expect(reading.hostBytes).toBe(pictures.flat!.host.bytes);
    draw.mockClear();
    const replay = pictures.flat!.host.replay(pictures.flat!.scene, {} as GPUTextureView, {} as GPUTextureView, 2);
    expect(replay.map(entry => entry.name)).toEqual(['body', 'surface']);
    expect(draw).toHaveBeenCalledTimes(2);
    pictures.destroy();
    expect(log.slice(-4)).toEqual([...names].reverse().map(name => 'release ' + name));
  });
});

it('reports a refused plug by name and releases earlier passes without publishing a renderer', async () => {
  const { open, pictures } = visit(), log: string[] = [];
  const bad = plug('volume', log, vi.fn());
  bad.picture!.open = vi.fn().mockRejectedValue(new Error('bad module'));
  await planted([plug('surface', log, vi.fn()), bad], async () => {
    expect(await open()).toMatchObject({ ok: false, error: { kind: 'setup', message: expect.stringContaining('volume') } });
    expect(log).toEqual(['open surface', 'release surface']);
    expect(pictures.flat).toBeUndefined();
  });
});

it('keeps a late opening from bringing back a destroyed renderer', async () => {
  const { open, pictures } = visit(), log: string[] = [];
  const late = plug('point', log, vi.fn()), make = late.picture!.open;
  late.picture!.open = async (...args) => {
    pictures.destroy();
    return make(...args);
  };
  await planted([late], async () => {
    await open();
    expect(pictures.flat).toBeUndefined();
    expect(log).toEqual(['open point', 'release point']);
  });
});

it('opens only systems that are on, and lets each ask what its plug reads', async () => {
  const log: string[] = [], off: Plug = { ...plug('volume', log, vi.fn()), onlyWith: 'peoples' }, on: Plug = { ...plug('point', log, vi.fn()), reads: ['light'] };
  const { open, pictures, lease } = visit(), opened = vi.spyOn(on.picture!, 'open');
  await planted([off, on], async () => {
    expect((await open()).ok).toBe(true);
    expect(log).toEqual(['open point']);
    const [given, take] = opened.mock.calls[0]!;
    expect(given).toBe(lease);
    expect(await take('light')).toEqual({ ok: false, error: { kind: 'not-in-yet', face: 'light', asker: 'test-point' } });
    await expect(take('waters')).rejects.toThrow('among what it reads');
    pictures.destroy();
  });
});

it('retains the worker selection for a host that needs it without asking again for a still view', async () => {
  const { open, pictures, sent, deliver } = visit();
  const frames = flightFrames(1), world = new BareSelection(undefined, undefined, undefined, openWeb());
  const marks = [{ frame: frames.scene.id, position: [0, 0, 0] as [number, number, number], scope: 'ground' as const }];
  const state = { address: frames.scene.id, camera: defaultCamera(320, 240), clock: { now: 0n },
    debug: { ...DEBUG, system: 'bare' }, flightFrames: () => frames, changeMarks: () => marks };
  const seen = vi.fn();
  const card = plug('surface', [], frame => seen(frame.reading?.choices));
  const load = card.picture!.open;
  card.picture!.open = async (...args) => ({ ...await load(...args), needs: ['reading'] });
  await planted([card], async () => {
    expect((await open()).ok).toBe(true);
    const render = (force = false) => pictures.flat!.render(state, force, performance.now());
    render();
    const { result, transfer } = world.answer(sent[0]!);
    deliver(structuredClone(result, { transfer }));
    await vi.waitFor(() => {
      render();
      expect(seen).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ address: 'changes', level: 'changes' })]));
    });
    expect(sent[0]!.picture).toBe(true);
    expect(sent[0]!.look).toBeUndefined();
    seen.mockClear();
    render(true);
    expect(seen).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ address: 'changes', level: 'changes' })]));
    expect(sent).toHaveLength(1);
    pictures.destroy();
  });
});

it('places standing solids between water and points with the optical passes last', async () => {
  const { open, pictures } = visit(), log: string[] = [];
  const order = ['body', 'surface', 'water', 'solid', 'point', 'volume', 'lens', 'telescope', 'film'] as const;
  await planted([...order].reverse().map(name => plug(name, log, vi.fn())), async () => {
    expect((await open()).ok).toBe(true);
    expect(log).toEqual(order.map(name => 'open ' + name));
    pictures.destroy();
  });
});

it('sends pressure changes and the world cause panel for a still visit', async () => {
  const { open, pictures, sent, deliver } = visit();
  const frames = flightFrames(1), world = new BareSelection(undefined, undefined, undefined, openWeb());
  const worldView: WorldView = { showCauses: false, redraw() {} };
  const causeChain = vi.fn(() => ({
    bodyId: 'A1', bodyName: 'Giant', kind: 'gas giant', latDeg: 0, lonDeg: 0,
    depthBar: worldView.depthBar, steps: [{ stage: 'Warmth', value: 'Cloud deck', from: ['pressure'] }],
  }));
  const state = {
    address: frames.scene.id, camera: defaultCamera(320, 240), clock: { now: 0n },
    debug: { ...DEBUG, system: 'bare' }, flightFrames: () => frames, worldView, causeChain,
  };
  const control = inspection.verbs.find(verb => verb.name === 'world-view')!;
  const ask = (args: string[]) => control.answer({
    args, flags: {}, address: state.address, moment: 0n, seed: 1, how: NONE,
    take: async name => ({ ok: false, error: { kind: 'not-in-yet', face: name, asker: 'test' } }),
    visit: {
      worldView: args => changeWorldView(worldView, args), camera: () => state.camera, look() {}, setMoment() {},
      go: async () => ({ ok: true, value: undefined }), change: async () => ({ ok: true, value: undefined }),
    },
  });
  expect((await open()).ok).toBe(true);
  try {
    const render = () => pictures.flat!.render(state, false, performance.now());
    const reply = () => {
      const { result, transfer } = world.answer(sent.at(-1)!);
      deliver(structuredClone(result, { transfer }));
    };
    await render();
    expect(sent[0]!.depthBar).toBeUndefined();
    expect(causeChain).not.toHaveBeenCalled();
    reply();
    await expect(ask(['depth', '10'])).resolves.toMatchObject({ ok: true, value: { depthBar: 10 } });
    await expect(ask(['causes', 'on'])).resolves.toMatchObject({ ok: true, value: { showCauses: true } });
    await render();
    expect(sent[1]).toMatchObject({ depthBar: 10, viewChanged: true, cause: { depthBar: 10 } });
    reply();
    expect(world.out.letters.count).toBeGreaterThan(0);
    await expect(ask(['depth', '0'])).resolves.toMatchObject({ ok: false, error: { kind: 'usage' } });
    expect(worldView.depthBar).toBe(10);
    await expect(ask(['causes', 'off'])).resolves.toMatchObject({ ok: true, value: { showCauses: false } });
    await render();
    expect(sent[2]).toMatchObject({ depthBar: 10, viewChanged: true });
    expect(sent[2]!.cause).toBeUndefined();
  } finally {
    pictures.destroy();
  }
});
