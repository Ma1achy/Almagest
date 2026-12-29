import { expect, it, vi } from 'vitest';
import * as subject from '../../src/app/measure/subject';
import { Visit } from '../../src/app/measure/proof-session';
import { runTour } from '../../src/app/measure/proof-tour';
import { ProofPlaces } from '../../src/app/measure/proof-places';
import { ProofSources } from '../../src/app/measure/proof-sources';
import { Unverified } from '../../src/app/measure/proof';
import { findPlace } from '../../src/app/bench/places';
import { sharedCatalogue, type LoadedPlace } from '../../src/app/bench/load-place';
import { defaultCamera, type CameraState } from '../../src/core/camera';
import { systemFrames, type BodyScene } from '../../src/engine/body/scene';
import { Things } from '../../src/engine/things';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { makeDefaultObs } from '../../src/session/defaults';
import type { RendererSession } from '../../src/session/renderer-session';
import { StarSystemHost } from '../../src/session/star-system';
import { moved, Universe } from '../../src/session/universe';
import * as address from '../../src/universe/address';
import { UniverseClock } from '../../src/universe/clock';
import { ETA_NOW } from '../../src/universe/cosmology';
import type { Address, Vec3 } from '../../src/universe/interface';
import type { Call, Post } from '../../src/universe/pool';
import { flightFrames } from '../../src/universe/scene-frames';
import { galaxyAt } from './universe-fixtures';

function host() {
  const camera = defaultCamera(128, 128), obs = makeDefaultObs(), params = {};
  let scene: BodyScene | null = null;
  const renderer = { ready: true, device: {}, gpu: { nonFiniteCount: 0 }, structure: { params },
    bodies: null as BodyScene | null, things: new Things(), prepareBodies() {}, getStructureAnchors: () => [] };
  const s = {
    renderer, camera, obs, params, qualityTier: 'desktop_96k', activeScenario: { id: 'test' }, clock: new UniverseClock(),
    customBands: [], debug: {}, syncInstrument() {}, applyPreset() {}, markDirty() {}, markModelDirty() {},
    setObs(patch: object) { Object.assign(obs, patch); },
    setCameraMode(mode: CameraState['mode']) { camera.mode = mode; },
    setCamera(patch: object) { Object.assign(camera, patch); },
    setBodies(b: BodyScene | null) { scene = renderer.bodies = b; },
    showSystem(b: BodyScene, shown: boolean) { scene = b; renderer.bodies = shown ? b : null; },
    flightFrames() { return flightFrames(galaxyScale(s.params), scene ? systemFrames(scene) : undefined); },
  } as unknown as RendererSession;
  Object.assign(s, { starSystem: new StarSystemHost(s) });
  return s;
}

async function background(s: RendererSession, privateKey?: string) {
  const worker: Post = { onmessage: null, postMessage(message) {
    const { method, id, args } = message as Call;
    if (method === 'record') {
      const value = sharedCatalogue().recordNow(args[0] as Address, ETA_NOW);
      queueMicrotask(() => worker.onmessage!({ data: { id, value } }));
    }
  } };
  const u = s.universe = new Universe(s, () => worker, 1);
  await u.open(s.obs.universeAt);
  const at = u.stage.axes[2].map(x => -300 * x) as Vec3;
  if (privateKey) {
    const { place, ...stage } = u.stage;
    const kept = new Map([[privateKey, { ...stage, record: undefined, key: privateKey, own: true, seen: galaxyAt([0, 0, 0], privateKey), place: moved(place, at) }]]);
    Object.assign(u, { kept });
  }
  u.sky({ width: 128, height: 128, focal: 100, position: [0, 0, 0], unitKpc: 1,
    rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, [.65, .55, .45], 0);
  return u;
}

it('refuses a private galaxy with a plausible address and discards the earlier picture', async () => {
  const s = host(), save = vi.fn(), review = vi.fn();
  const key = '10/297/449/222/0';
  let frames = 0;
  const capture = vi.spyOn(subject, 'pixels').mockResolvedValue({ width: 1, height: 1, data: new Uint8ClampedArray(4) });
  const beat = vi.spyOn(Visit.prototype, 'beat').mockImplementation(async () => {
    const u = await background(s, frames++ ? key : undefined);
    expect(u.counts.galaxies).toBe(frames - 1);
    return frames;
  });
  s.renderer.waitForGpuIdle = async () => {};
  s.advance = () => false;
  s.atRest = () => true;
  s.frame = () => ({ held: false } as never);
  vi.stubGlobal('Worker', class {});
  vi.stubGlobal('document', { getElementById: () => null });
  try {
    const [row] = await runTour(s, {} as HTMLCanvasElement, { only: 'field', save, review });
    expect(row?.status, row?.measured).toBe('not in yet');
    expect(frames).toBe(2);
    expect(capture).toHaveBeenCalledTimes(1);
    expect(row!.measured).toContain('Private galaxy');
    expect(row!.sources.join()).toContain(key);
    expect(save).not.toHaveBeenCalled();
    expect(review).not.toHaveBeenCalled();
  } finally { beat.mockRestore(); capture.mockRestore(); vi.unstubAllGlobals(); }
});

it('reads the galaxy from the catalogue and rejects a kept seed, edited scene or painted field', async () => {
  const s = host(), places = new ProofPlaces(), sources = new Set<string>();
  const visit = new Visit(s, {} as HTMLCanvasElement, new AbortController().signal, 128, () => {});
  try {
    visit.begin(sources);
    const loaded = await visit.open('galaxy');
    expect(loaded.place.number).toBe('UnG 4V8H NWC4-K');
    const u = await background(s);
    visit.verify();
    expect([...sources].join()).toContain(u.stage.key);
    const place = findPlace('galaxy'), record = places.sky.recordNow(place.where.galaxy, ETA_NOW);
    const verify = () => new ProofSources(sources, { ...loaded, place, record }, s);
    expect(verify).not.toThrow();
    const wrongSeed = address.drawnSeed(place.seed, record.address) + 1;
    const substitute = vi.spyOn(address, 'drawnSeed').mockReturnValue(wrongSeed);
    try {
      expect(verify).toThrow('drawing seed that does not match its address');
      expect(() => places.resolve('galaxy')).toThrow('drawing seed that does not match its address');
    } finally { substitute.mockRestore(); }
    s.obs.enableForegroundStars = true;
    expect(() => visit.verify()).toThrow('by chance');
    s.obs.enableForegroundStars = false;
    u.stage.record = { ...u.stage.record!, turn: u.stage.record!.turn + 1 };
    expect(() => visit.verify()).toThrow('edited galaxy');
    u.stage.record = loaded.record;
    s.params.seed++;
    expect(() => visit.verify()).toThrow(Unverified);
    s.params.seed--;
    u.edited();
    expect(() => visit.verify()).toThrow('edited galaxy');
  } finally { visit.close(); }
});

it('follows the resolved star to its world and rejects extra bodies and planted items', async () => {
  const s = host(), sources = new Set<string>();
  const visit = new Visit(s, {} as HTMLCanvasElement, new AbortController().signal, 128, () => {});
  try {
    visit.begin(sources);
    const loaded: LoadedPlace = await visit.open('planet');
    const { place } = loaded;
    expect(place.number).toBe('UnS 4Q6Q VGG4-ACPJMGG01DED-A5-Z');
    expect(() => new ProofSources(sources, { ...loaded, star: undefined }, s)).toThrow('The star does not match its catalogue address');
    await background(s);
    visit.verify();
    const host = s.starSystem, scene = s.renderer.bodies!;
    expect(host.star?.in).toEqual(place.where.star!.in);
    expect([...sources].join()).toContain('System ' + host.system!.spec.seed);
    const target = scene.spheres.find(b => b.id === place.where.body)!;
    expect(target.planet).toBeDefined();
    expect(target.air).toBeDefined();
    expect([...sources].join()).toContain(', ' + target.id + ', land');
    s.renderer.waitForGpuIdle = async () => {};
    s.readback = async () => {
      expect(s.renderer.bodies!.spheres.find(b => b.id === target.id)!.air).toBeUndefined();
      expect(s.renderer.bodies!.spheres.find(b => b.id === target.id)!.land).toBe(target.land);
      throw Error('Readback interrupted');
    };
    await expect(visit.pixels('scene', { id: target.id, layer: 'air' })).rejects.toThrow('Readback interrupted');
    expect(s.renderer.bodies).toBe(scene);
    expect(target.air).toBeDefined();
    scene.spheres.push({ ...target, id: 'private' });
    expect(() => visit.verify()).toThrow('unrecorded body private');
    scene.spheres.pop();
    s.renderer.things.put({ frame: scene.frame.id, layer: 0, level: 0, at: [0, 0, 0] },
      { id: 'private', reachM: () => 1 } as never, [{ n: 0 } as never]);
    expect(() => visit.verify()).toThrow('No world record for private');
  } finally { visit.close(); }
});
