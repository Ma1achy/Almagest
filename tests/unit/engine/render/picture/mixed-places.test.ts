import { afterEach, describe, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { outshinesEveryGalaxyWm2Sr } from '../../../../../src/engine/render/level/day-sky';
import { SkyKeeper } from '../../../../../src/engine/render/volume/kept-sky/keeper.gpu';
import { SkyPassage } from '../../../../../src/engine/render/volume/kept-sky/passage';
import { SKY_FROM_M } from '../../../../../src/engine/render/volume/kept-sky/volume';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import type { FlatFrame, Host } from '../../../../../src/engine/render/frame/hosts';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import * as packing from '../../../../../src/engine/render/picture/pack';
import type { PixelRect } from '../../../../../src/engine/render/picture/pack';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import { apart, RenewedPlaces } from '../../../../../src/engine/render/picture/renew';
import { LIGHT_COMPUTE_PIPELINES } from '../../../../../src/engine/render/picture/screen.gpu';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { createSurfaceHitGrid, LightScene, type LightGiver } from '../../../../../src/engine/render/picture/contract';
import { HISTORY_PIXEL_BYTES } from '../../../../../src/engine/render/picture/pack';
import { reprojectCode } from '../../../../../src/engine/render/picture/shader-code';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { TileBatch } from '../../../../../src/engine/render/picture/work-bounds';
import { strictGpuDevice } from './strict-device';

afterEach(() => { vi.restoreAllMocks(); });

const WIDE = 640, HIGH = 400;

async function standing() {
  const sim = strictGpuDevice(), host = valueOf(await FlatHost.create(sim.device, sim.canvas)), frames = flightFrames(1);
  const camera = { ...defaultCamera(WIDE, HIGH), mode: 'fly' as const }, scene = new FlatScene(), space = scene.spaces[scene.space(frames.scene)]! as LuminousSpace;
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n }, { budget: 1, errorPx: 1 }, new FlatScene());
  const comes = (n: number) => { space.light = { address: 'galaxy', watts: [1e36, 1e36, 1e36], parts: [], regions: { key: 'regions ' + n, count: 1, rows: Float32Array.of(0, 0, -2000, 15, 1e32, 2e31, 2e31), takenW: [1e32, 2e31, 2e31] } }; };
  const solid = { name: 'surface', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, surfaceRevision: '', encodeSurfaceHits: () => succeeded(undefined) } as Host<FlatFrame> & { surfaceRevision: string };
  host.picture.add(solid);
  host.lightMode = 'light';
  comes(0);
  const input = { scene, camera, frames, reading, force: true };
  const show = () => { host.prepare(input); host.draw(input); };
  show();
  await vi.waitFor(() => expect(sim.createComputePipelineAsync).toHaveBeenCalledTimes(LIGHT_COMPUTE_PIPELINES), 60_000);
  await vi.waitFor(() => expect(host.instrument).toBeDefined(), 60_000);
  await new Promise(resolve => setTimeout(resolve, 0));
  return { sim, host, show, comes, solid, camera, scene, reading, frame: scene.space(frames.scene) };
}

const tilesOf = ([left, top, right, bottom]: PixelRect) => {
  const all: number[] = [];
  for (let y = Math.floor(top / 16); y < Math.ceil(bottom / 16); y++) for (let x = Math.floor(left / 16); x < Math.ceil(right / 16); x++) all.push(y * Math.ceil(WIDE / 16) + x);
  return all;
};

// a chip that has room for so many tiles in a frame
const slow = (tilesAFrame: number) => {
  const { next } = TileBatch.prototype;
  vi.spyOn(TileBatch.prototype, 'next').mockImplementation(function (this: TileBatch, first, count, ...rest) { return next.call(this, first, Math.min(count, tilesAFrame), ...rest); });
};

it('never shows a place of which one tile has had its rays since matter came and another has not', async () => {
  const { sim, host, show, comes } = await standing(), across = WIDE / 16, down = HIGH / 16, clock = vi.spyOn(performance, 'now');
  let nowMs = 1e6;
  clock.mockImplementation(() => nowMs);
  for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { nowMs += 16; show(); }
  slow(90);
  const composed = vi.spyOn(packing, 'composeUniformWords'), renewed = vi.spyOn(packing, 'reprojectUniformWords'), since = vi.spyOn(RenewedPlaces.prototype, 'since');
  // the places renewed and not whole yet, each with those of its tiles that have had rays since
  let midway = 0;
  let places: { readonly rect: PixelRect; readonly had: Set<number> }[] = [], shown = 0, whole = 0, n = 0;
  const come: PixelRect[][] = [[[100, 60, 300, 200]], [[260, 150, 420, 330], [30, 300, 90, 380]], [[290, 90, 330, 130]], [[500, 40, 620, 300]]];
  for (let frame = 0; frame < 600; frame++) {
    nowMs += 16;
    if (frame % 9 === 0 && n < come.length) { since.mockReturnValueOnce(come[n]!); comes(++n); }
    composed.mockClear(); renewed.mockClear(); sim.dispatches.length = 0;
    show();
    // two places that meet while neither is whole are one
    for (const rect of apart([...renewed.mock.calls[0]?.[14] ?? []], Infinity)) {
      const [joined] = apart([rect, ...places.map(place => place.rect)], Infinity).filter(one => tilesOf(rect).every(tile => tilesOf(one).includes(tile)));
      places = [...places.filter(place => !tilesOf(place.rect).some(tile => tilesOf(joined!).includes(tile))), { rect: joined!, had: new Set() }];
    }
    for (const [, first, count, , , , , , , spread = 1, area] of composed.mock.calls) for (let k = first; k < first + count; k++) {
      const { left, top, wide, high } = area ?? { left: 0, top: 0, wide: across, high: down }, slot = k * spread % (wide * high), tile = (top + Math.floor(slot / wide)) * across + left + slot % wide;
      for (const { rect, had } of places) if (tilesOf(rect).includes(tile)) had.add(tile);
    }
    midway += Number(places.some(({ rect, had }) => had.size > 0 && had.size < tilesOf(rect).length));
    if (!sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) continue;
    shown++;
    for (const { rect, had } of places) expect([0, tilesOf(rect).length], `frame ${frame}, place ${rect}, ${had.size} of ${tilesOf(rect).length} tiles`).toContain(had.size);
    whole += places.filter(({ had }) => had.size).length;
    places = places.filter(({ had }) => !had.size);
  }
  expect(n).toBe(come.length);
  expect(whole, 'each arrival has been shown').toBeGreaterThan(1);
  expect(places).toEqual([]);
  expect(shown).toBeGreaterThan(5);
  expect(midway, 'frames in which a place had some of its rays').toBeGreaterThan(5);
  vi.restoreAllMocks();
  host.destroy();
}, 60_000);

it('gives the frame its own sweeps while a cover of all of it is asked for in every frame', async () => {
  const { host, show, comes } = await standing(), since = vi.spyOn(RenewedPlaces.prototype, 'since').mockReturnValue('goes on');
  for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { comes(i); show(); }
  expect(host.lightStats!.lightRounds).toBeGreaterThan(0);
  since.mockRestore();
  host.destroy();
}, 60_000);

it('shows the pieces of a craft that come one after another in a still room, and throws no ray away for them', async () => {
  const { sim, host, show, solid } = await standing(), tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16), frameMs = 20;
  let nowMs = 1e6;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { nowMs += frameMs; show(); }
  const composed = vi.spyOn(packing, 'composeUniformWords'), renewed = vi.spyOn(packing, 'reprojectUniformWords');
  const waiting: { readonly sinceMs: number; readonly had: Set<number> }[] = [], { lightRaysThrown, lightRestarts } = host.lightStats!;
  let longestMs = 0, seen = 0, asksHeld = 0;
  for (let frame = 0, pieces = 0; frame < 25_000 / frameMs; frame++) {
    nowMs += frameMs;
    if (frame * frameMs >= pieces * 250 && pieces < 80) { solid.surfaceRevision = String(++pieces); waiting.push({ sinceMs: nowMs, had: new Set() }); }
    composed.mockClear(); renewed.mockClear(); sim.dispatches.length = 0;
    show();
    asksHeld += Number(host.lightGathers);
    for (const call of renewed.mock.calls) expect(call[14] ?? [], 'no place loses its rays for a piece').toEqual([]);
    for (const [, first, count, , , live, , , , spread = 1, area] of composed.mock.calls) if (live === 'missing') for (let i = first; i < first + count; i++) {
      const slot = i * spread % ((area?.wide ?? 0) * (area?.high ?? 0) || tiles);
      for (const { had } of waiting) had.add(slot);
    }
    if (!sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) continue;
    while (waiting[0]?.had.size === tiles) { longestMs = Math.max(longestMs, nowMs - waiting.shift()!.sinceMs); seen++; }
  }
  expect(seen, 'pieces shown whole').toBe(80);
  expect(longestMs).toBeLessThanOrEqual(5000);
  expect(host.lightStats!.lightRaysThrown).toBe(lightRaysThrown);
  expect(host.lightStats!.lightRestarts).toBe(lightRestarts);
  expect(asksHeld, 'frames in which the next pieces are not asked for').toBe(0);
  host.destroy();
}, 60_000);

it('ends its picture, and brings each piece at most a picture later, while ground and matter come in every frame', async () => {
  const { sim, host, show, comes, solid } = await standing(), taken = vi.spyOn(packing, 'packLightMatter'), tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16), frameMs = 16, aFrame = 90;
  let nowMs = 1e6, n = 1, since = nowMs, longestMs = 0, cuts = 0, cutsInARow = 0, rounds = 0, ended = true, before = 0, restarts = 0, shownMs = nowMs, stayMs = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { nowMs += frameMs; show(); }
  slow(aFrame);
  // new matter changes all of the picture, and ground alone none of its rays
  vi.spyOn(RenewedPlaces.prototype, 'since').mockImplementation(() => taken.mock.calls.length ? [[0, 0, WIDE, HIGH]] : 'goes on');
  since = shownMs = nowMs;
  restarts = host.lightStats!.lightRestarts!;
  for (let frame = 0; frame < 10_000 / frameMs; frame++) {
    nowMs += frameMs;
    comes(++n); solid.surfaceRevision = String(n);
    taken.mockClear(); sim.dispatches.length = 0;
    show();
    const { lightRestarts, lightEveryPixelMs } = host.lightStats!;
    if (taken.mock.calls.length) { longestMs = Math.max(longestMs, nowMs - since); since = nowMs; }
    if (lightRestarts !== restarts) { cuts = ended ? 0 : cuts + 1; cutsInARow = Math.max(cutsInARow, cuts); ended = false; }
    restarts = lightRestarts!;
    if (lightEveryPixelMs && lightEveryPixelMs !== before) { rounds++; ended = true; }
    before = lightEveryPixelMs!;
    if (sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) { stayMs = Math.max(stayMs, nowMs - shownMs); shownMs = nowMs; }
  }
  // source: OURS, sixteen sweeps give each pixel its ray, two fifths more go before them coarsely, and each takes turns with a sweep over what the ground has changed
  const pictureMs = 2 * 1.4 * 16 * tiles / aFrame * frameMs;
  expect(cutsInARow, 'pictures cut short one after another').toBeLessThan(2);
  expect(rounds).toBeGreaterThanOrEqual(Math.floor(10_000 / pictureMs));
  expect(longestMs).toBeLessThan(pictureMs);
  host.destroy();
}, 120_000);

it('shows what it has by a time that is set, in a turn, at a new place and before a slow chip', async () => {
  const { sim, host, show, comes, camera } = await standing(), frameMs = 16, aFrame = 20, tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16), sweepMs = Math.ceil(tiles / aFrame) * frameMs;
  let nowMs = 1e6, n = 1;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { nowMs += frameMs; show(); }
  slow(aFrame);
  const longest = (seconds: number, each: (frame: number) => void) => {
    let shownMs = nowMs, most = 0;
    for (let frame = 0; frame < 1000 * seconds / frameMs; frame++) {
      nowMs += frameMs; each(frame); sim.dispatches.length = 0; show();
      if (sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) shownMs = nowMs;
      most = Math.max(most, nowMs - shownMs);
    }
    return most;
  };
  const turning = longest(3, frame => { const a = frame * .004; camera.flyQuat = [0, 0, Math.sin(a / 2), Math.cos(a / 2)]; });
  const flying = longest(3, frame => { camera.flyPos = [1e-3 * frame, -5.2, 4.2]; });
  camera.flyPos = [40, 3, 9];
  const arrived = longest(12, () => { comes(++n); });
  expect(turning, 'in a turn').toBeLessThanOrEqual(2 * frameMs);
  expect(flying, 'in a flight').toBeLessThanOrEqual(2 * frameMs);
  expect(arrived, 'at a new place').toBeLessThanOrEqual(5000 + 2 * sweepMs);
  host.destroy();
}, 120_000);

it('passes an air that is solved finer over as one, under a still eye, and never shows its rays beside those of the coarser one', async () => {
  const { sim, host, show, solid, scene, frame } = await standing(), tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16);
  let nowMs = 1e6, revision = 1;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const air = (): VolumeBlock => ({ key: 'air/world', revision, data: new Float32Array(1 << 17).fill(revision) });
  solid.giveLight = (_, picture) => {
    picture.add({ kind: 'custom-volume', address: 'world', frame, hookId: 2, unitM: 1, least: [-6e6, -6e6, -6e6], edge: 1.2e7, params: [1, 0, 0, 100], more: [0, 0, 1, 0], blocks: [scene.volumes.get('air/world')!] });
    return succeeded(undefined);
  };
  scene.volumes.hold(air());
  for (let i = 0; i < 600 && !host.lightStats?.lightRounds; i++) { nowMs += 16; show(); }
  expect(host.lightStats!.lightRounds).toBeGreaterThan(0);
  slow(90);
  const composed = vi.spyOn(packing, 'composeUniformWords'), written = vi.spyOn(sim.device.queue, 'writeBuffer');
  let had = new Set<number>(), stands = revision, passed = 0;
  for (let frame = 0; frame < 900; frame++) {
    nowMs += 16;
    if (frame % 300 === 0) { revision++; scene.volumes.hold(air()); }
    composed.mockClear(); written.mockClear(); sim.dispatches.length = 0;
    show();
    const tables = written.mock.calls.filter(([, , data, from = 0, bytes]) => {
      const sent = data instanceof ArrayBuffer ? new Float32Array(data, from, bytes === undefined ? undefined : bytes / 4) : data as Float32Array;
      return sent.length > 1000 && sent[0] === revision && sent[999] === revision;
    });
    if (tables.length && stands !== revision) had = new Set();
    for (const [, first, count, , , , , , , spread = 1, area] of composed.mock.calls) for (let i = first; i < first + count; i++) had.add(i * spread % ((area?.wide ?? 0) * (area?.high ?? 0) || tiles));
    if (tables.length) stands = revision;
    if (!sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) continue;
    expect([0, tiles], `frame ${frame}, revision ${stands}: ${had.size} of ${tiles} tiles`).toContain(had.size);
    if (had.size === tiles) passed = Math.max(passed, stands);
  }
  expect(passed, 'the last air is shown whole').toBe(revision);
  host.destroy();
}, 120_000);

it('takes an air with other tables for a place of its own, and waters for none, whose surface hits tell of them', () => {
  const view = { width: 960, height: 600, focalPx: 600 }, channels = valueOf(channelsOf(visibleBands)), places = new RenewedPlaces(new Set([1]));
  const world = (air: number, sea: number, light = 1) => {
    const one = new LightScene(view, visibleBands, channels), body = { kind: 'custom-volume' as const, address: 'world', frame: 0, unitM: 1, least: [-10, -10, -10] as Vector3, edge: 20 };
    one.add({ ...body, hookId: 2, params: [light, 0, 0, 0], blocks: [{ key: 'air', revision: air, data: new Float32Array(4) }] });
    one.add({ ...body, hookId: 3, params: [1, 0, 0, 0], bySurface: true, blocks: [{ key: 'sea', revision: sea, data: new Float32Array(4) }] });
    return places.since(one, undefined, () => 'yes');
  };
  expect(world(1, 1)).toBeUndefined();
  expect(world(1, 2)).toEqual([]);
  expect(world(2, 2)).toEqual([[0, 0, 960, 600]]);
  expect(world(2, 2)).toEqual([]);
  expect(world(2, 2, 2)).toEqual([[0, 0, 960, 600]]);
  expect(places.recent().map(({ block, revision, renewed }) => [block, revision, renewed])).toEqual([['air', '1', true], ['sea', '1', true], ['sea', '2', false], ['air', '2', true]]);
});

it('asks again only where a world stands when its water or its air comes or goes, and keeps the rays of the sky beside it', () => {
  const view = { width: 960, height: 600, focalPx: 600 }, channels = valueOf(channelsOf(visibleBands)), places = new RenewedPlaces(new Set([1]));
  let programs: Readonly<Record<number, string>> = { 2: 'air', 3: 'waters' };
  const world = (...hooks: number[]) => {
    const one = new LightScene(view, visibleBands, channels);
    one.surfaceHits = { data: new Float32Array(20) } as never;
    for (const hookId of hooks) one.add({ kind: 'custom-volume', address: 'world', frame: 0, unitM: 1, least: [-1, -1, 19], edge: 2, hookId, params: [1, 0, 0, 0], ...hookId === 3 && { bySurface: true as const }, blocks: [{ key: 'own ' + hookId, revision: 1, data: new Float32Array(4) }] });
    return places.since(one, undefined, () => 'yes', hookId => programs[hookId]);
  };
  expect(world(2)).toBeUndefined();
  const [rect] = world(2, 3) as PixelRect[];
  expect(rect![2] - rect![0]).toBeLessThan(80);
  expect(world(2, 3)).toBe('goes on');
  expect(world(3)).toEqual([rect]);
  programs = { 3: 'waters' };
  expect(world(2, 3), 'no ray sees a body whose program is still compiled').toBe('goes on');
  programs = { 2: 'air', 3: 'waters' };
  expect(world(2, 3)).toEqual([rect]);
  programs = { 2: 'air with clouds', 3: 'waters' };
  expect(world(2, 3), 'another program for the same body').toEqual([rect]);
});

it('asks again behind a craft only for the rays that go past it when the sky comes, and for all where the gas is as near as the craft', () => {
  const words = 12, wide = 8, count = wide * wide, hits = new Float32Array(20 * count), rays = new Float32Array(words * count), flags = new Uint32Array(rays.buffer), before = new Float32Array(HISTORY_PIXEL_BYTES / 4 * count), was = new Uint32Array(before.buffer);
  const TRACED = 2, HISTORY = 4, OPAQUE = 16, CRAFT_M = 5;
  for (let i = 0; i < count; i++) {
    const craft = i % wide < 4;
    if (craft) hits.set([CRAFT_M], 20 * i); else hits.set([0], 20 * i);
    rays.set([1, 1, 1, craft ? CRAFT_M : 1e38, 1, 1, 1], words * i);
    flags[words * i + 11] = TRACED | HISTORY;
    before.set([1, 1, 1, craft ? CRAFT_M : 1e38], HISTORY_PIXEL_BYTES / 4 * i);
    was[HISTORY_PIXEL_BYTES / 4 * i + 7] = HISTORY | (craft ? OPAQUE : 0);
  }
  const left = (behindM: number) => {
    const now = rays.slice(), still = [0, 0, 0] as const;
    new WgslExec(new WgslParser().parse(reprojectCode())).dispatchWorkgroups('renewPicture', [1, 1, 1], {
      0: { 0: { uniform: packing.reprojectUniformWords(wide, wide, false, false, 10, 10, 0, true, still, still, still, still, 0, wide, [[0, 0, wide, wide]], behindM) }, 1: before, 2: hits, 3: new Float32Array(words * count), 4: now },
    });
    const kept = new Uint32Array(now.buffer);
    return Array.from({ length: wide }, (_, x) => (kept[words * x + 11]! & TRACED) !== 0);
  };
  expect(left(1e12)).toEqual([true, true, true, true, false, false, false, false]);
  expect(left(1)).toEqual(Array(wide).fill(false));
});

it('takes a change of the light of the far sky for a place behind everything, and one of a hundredth for none', () => {
  const view = { width: 960, height: 600, focalPx: 600 }, channels = valueOf(channelsOf(visibleBands)), places = new RenewedPlaces(new Set([1]));
  const sky = (light: number) => { const one = new LightScene(view, visibleBands, channels); one.add({ kind: 'far', address: 'web', radianceWm2Sr: [light, light, light] }); return places.since(one, undefined, () => 'yes'); };
  expect(sky(1)).toBeUndefined();
  expect(sky(1.01)).toEqual([]);
  expect(sky(2)).toEqual([[0, 0, 960, 600]]);
  expect(places.behindM).toBe(Infinity);
});

it.each([['a quick chip', Infinity, 0.3], ['a chip that takes ten seconds for a sweep', 320, 5.1]] as const)('goes on showing and gets better while maps come one a second for a minute, on %s', async (_, raysAFrame, mostS) => {
  const { sim, host, show, comes } = await standing(), clock = vi.spyOn(performance, 'now'), frameMs = 50, tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16);
  let nowMs = 1e6, shownMs = nowMs, longestMs = 0, asked = 0;
  clock.mockImplementation(() => nowMs);
  const { next } = TileBatch.prototype, slowed = vi.spyOn(TileBatch.prototype, 'next').mockImplementation(function (this: TileBatch, first, count, perTile, ...rest) {
    return next.call(this, first, Math.min(count, Math.max(1, Math.floor(raysAFrame / perTile))), perTile, ...rest);
  });
  const since = vi.spyOn(RenewedPlaces.prototype, 'since'), composed = vi.spyOn(packing, 'composeUniformWords'), visits = new Set<number>();
  for (let frame = 0; frame < 60_000 / frameMs; frame++) {
    nowMs += frameMs;
    if (frame % 20 === 0) {
      const n = frame / 20, left = 32 * (n * 7 % 18), top = 32 * (n * 5 % 11);
      since.mockReset().mockReturnValueOnce([[left, top, left + 60, top + 60]]).mockReturnValue([]);
      comes(++asked);
    }
    sim.dispatches.length = 0;
    composed.mockClear();
    show();
    for (const [, first, count, , , , , , , spread = 1, area] of composed.mock.calls) if (!area) for (let i = first; i < first + count; i++) visits.add(i * spread % tiles);
    if (!sim.dispatches.some(({ label }) => label === 'Resolve light radiance')) continue;
    longestMs = Math.max(longestMs, nowMs - shownMs);
    shownMs = nowMs;
  }
  longestMs = Math.max(longestMs, nowMs - shownMs);
  expect(longestMs / 1000).toBeLessThanOrEqual(mostS);
  expect(visits.size, 'every tile of the frame has had rays').toBe(tiles);
  expect(host.lightStats!.lightRaysSent).toBeGreaterThan(host.lightStats!.lightRaysThrown);
  for (const spy of [clock, slowed, since, composed]) spy.mockRestore();
  host.destroy();
}, 120_000);

it('puts places that meet together, and those that waste least when there are too many', () => {
  expect(apart([[0, 0, 10, 10], [20, 0, 30, 10], [8, 8, 22, 12]])).toEqual([[0, 0, 30, 12]]);
  const two = apart([[0, 0, 10, 10], [500, 500, 510, 510], [12, 0, 22, 10]], 2);
  expect(two).toHaveLength(2);
  expect(two).toContainEqual([500, 500, 510, 510]);
});

it('keeps its rays while large tables are on their way over several frames and the ground below changes meanwhile', async () => {
  const { host, show, comes, solid, scene, frame } = await standing(), frameMs = 16;
  let nowMs = 1e6, revision = 1, ground = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  // source: debug-picture/rows/places.ts ROWS_A_FRAME_BYTES, 3 MB a frame, so that these tables take six
  const sky = (): VolumeBlock => ({ key: 'sky', revision, data: new Float32Array(1 << 22).fill(revision) });
  solid.giveLight = (_, picture) => {
    picture.add({ kind: 'custom-volume', address: 'world', frame, hookId: 3, bySurface: true, unitM: 1, least: [-6e6, -6e6, -6e6], edge: 1.2e7, params: [1, 0, 0, 100], more: [0, 0, 1, 0], blocks: [scene.volumes.get('sky')!] });
    return succeeded(undefined);
  };
  solid.encodeSurfaceHits = (_, step) => { step.target.markWritten(); return succeeded(undefined); };
  scene.volumes.hold(sky());
  for (let i = 0; i < 900 && !host.lightStats?.lightRounds; i++) { nowMs += frameMs; show(); }
  expect(host.lightStats!.lightRounds).toBeGreaterThan(0);
  vi.spyOn(RenewedPlaces.prototype, 'since').mockReturnValue('goes on');
  const { lightRestarts } = host.lightStats!;
  for (let i = 0; i < 600; i++) {
    nowMs += frameMs;
    if (i % 60 === 0) { revision++; scene.volumes.hold(sky()); comes(revision); }
    if (i % 4 === 0) solid.surfaceRevision = String(++ground);
    show();
  }
  expect(host.lightStats!.lightRestarts! - lightRestarts!, 'whole pictures begun again').toBe(0);
  host.destroy();
}, 120_000);

it('throws no rays away and comes to a whole picture while waters come one after another to a picture that is still drawn', async () => {
  const { host, show, comes, solid, scene, frame } = await standing(), frameMs = 16;
  let nowMs = 1e6, revision = 1;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const corners = (): VolumeBlock => ({ key: 'waters/corners', revision, data: new Float32Array(1 << 21).fill(revision) });
  solid.giveLight = (_, picture) => {
    picture.add({ kind: 'custom-volume', address: 'world', frame, hookId: 3, bySurface: true, unitM: 1, least: [-6e6, -6e6, -6e6], edge: 1.2e7, params: [1, 0, 0, 100], more: [0, 0, 1, 0], blocks: [scene.volumes.get('waters/corners')!] });
    return succeeded(undefined);
  };
  solid.encodeSurfaceHits = (_, step) => { step.target.markWritten(); return succeeded(undefined); };
  let waters = 0;
  vi.spyOn(scene.water, 'version', 'get').mockImplementation(() => waters);
  scene.volumes.hold(corners());
  // source: MEASURED, low Earth on the chip (2 January 2027): 28 restarts by the ground in a minute, all of torn pictures, while waters came every two seconds and a tile or nine went out at a time
  slow(30);
  const since = vi.spyOn(RenewedPlaces.prototype, 'since');
  for (let i = 0; i < 60; i++) { nowMs += frameMs; show(); }
  const { lightRestarts } = host.lightStats!;
  since.mockImplementation(() => [[100, 60, 180, 120]]);
  let wholeAt = 0;
  for (let i = 0; i < 1200 && !wholeAt; i++) {
    nowMs += frameMs;
    if (i % 120 === 0) { waters++; revision++; scene.volumes.hold(corners()); comes(revision); solid.surfaceRevision = 'waters ' + waters; }
    show();
    if (host.lightStats!.lightRounds) wholeAt = i;
  }
  expect(host.lightStats!.lightRestartsTorn, 'pictures whose rays met other waters than their hits').toBe(0);
  expect(host.lightStats!.lightRestarts! - lightRestarts!, 'whole pictures begun again').toBe(0);
  expect(wholeAt, 'the frame in which every pixel had had its ray').toBeGreaterThan(0);
  host.destroy();
}, 120_000);

it('gives every tile one ray before any has a second, also where rays become dear within the first sweep', async () => {
  const { host, show } = await standing(), tiles = Math.ceil(WIDE / 16) * Math.ceil(HIGH / 16);
  let nowMs = 1e6, room = 1e6;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  vi.spyOn(TileBatch.prototype, 'room').mockImplementation(() => room);
  slow(40);
  const strides = new Set<number>();
  for (let i = 0; i < 2; i++) { nowMs += 16; show(); }
  room = 40;
  for (let i = 0; i < tiles / 40 - 4; i++) {
    nowMs += 16;
    show();
    strides.add(host.lightStats!.lightStride!);
  }
  expect([...strides]).toEqual([16]);
  host.destroy();
}, 120_000);

// source: MEASURED, Earth and Mars from space on the chip (2 January 2027): two minutes after the arrival 627 pages of ground, 15,260 triangles of water and the air were ready, and the picture wore the first previews of the ground alone
describe('a world whose first ground stands', () => {
  const HOOK = 3, EVERY = 12, WITHIN = 700;
  type Piece = 'water' | 'air' | 'ground';
  const orders: [string, readonly Piece[], boolean, boolean?][] = [['water, air, ground'], ['water, ground, air'], ['air, water, ground'], ['air, ground, water'], ['ground, water, air'], ['ground, air, water'], ['air, ground'], ['ground, air']]
    .map(([name]): [string, readonly Piece[], boolean, boolean?] => [name!, name!.split(', ') as Piece[], true]);
  it.each<(typeof orders)[number]>([...orders, ['water whose body has gone, air, ground', ['water', 'air', 'ground'], false], ['air, ground while the program of the ground is made anew', ['air', 'ground'], true, true]])('takes what comes in the order %s, though its first round never ends', async (_, order, stays, compiles) => {
    const { host, solid, scene, frame, reading, show } = await standing(), there = new Set<Piece>();
    let nowMs = 1e6, ground = 0, given = 0, stands = 0, drawn = 0, n = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const body = (address: string): LightGiver => ({ kind: 'custom-volume', address, frame, hookId: HOOK, bySurface: true, unitM: 1, least: [-6e6, -6e6, -6e6], edge: 1.2e7, params: [1, 0, 0, 100], more: [0, 0, 1, 0], blocks: [scene.volumes.get(address)!] });
    solid.wouldLight = () => there.has('air') ? [{ hookId: HOOK, address: 'world' }] : [];
    solid.giveLight = (_, picture) => { if (there.has('air')) picture.add(body('world')); return succeeded(undefined); };
    solid.encodeSurfaceHits = (_, step) => { step.target.markWritten(); return succeeded(undefined); };
    solid.laying = () => ({ laid: true, draws: 1 + ground, says: '' });
    // source: waters/pass.gpu.ts and lit-corners.gpu.ts, the marks are drawn from the corners that stand in the light, and water without them is lacking
    const lacks = () => there.has('water') && !(stays && stands);
    host.picture.add({ name: 'water', needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {}, get surfaceRevision() { return String(stands); },
      wouldLight: () => there.has('water') ? [{ hookId: HOOK, address: 'sea' }] : [],
      giveLight(_, picture) { given = Number(there.has('water')); if (given) picture.add(body('sea')); return succeeded(undefined); },
      lightStands() { stands = given; },
      encodeSurfaceHits(_, { target }) { drawn = Number(!lacks() && there.has('water')); if (drawn) target.markWritten(); return succeeded(lacks() ? ['no corners of water stand in the light'] : []); },
      laying: () => ({ laid: drawn > 0, draws: drawn, says: '' }),
    } as Host<FlatFrame>);
    for (const key of ['sea', 'world']) scene.volumes.hold({ key, revision: 1, data: new Float32Array(1 << 10) });
    slow(2);
    const turns = () => { nowMs += 16; if (++n % EVERY === 0) { if (there.has('ground')) solid.surfaceRevision = 'ground ' + ++ground; reading.selectionId = (reading.selectionId ?? 0) + 1; } show(); };
    for (let i = 0; i < 60; i++) turns();
    // the program of the ground that is shown is made anew, for as long as a compiler likes
    if (compiles) solid.encodeSurfaceHits = () => succeeded(['program Ground']);
    if (compiles) solid.laying = () => ({ laid: false, draws: 0, says: 'program Ground' });
    for (const piece of order) { there.add(piece); for (let i = 0; i < 40; i++) turns(); }
    for (let i = 0; i < WITHIN; i++) turns();
    const shown = host.holds();
    for (const piece of order) if (piece === 'air') expect(shown).toContain('volume world');
    if (there.has('water')) expect(shown).toContain('volume sea');
    if (there.has('water') && stays) expect(shown).toContain('laid water');
    if (compiles) expect(host.picture.laidRows('surface'), 'the ground that was shown').toBe(1);
    else expect(ground - host.picture.laidRows('surface') + 1, 'answers by which the ground shown is older than the newest').toBeLessThanOrEqual(1);
    expect(host.lightStats!.lightRounds, 'the first round has not ended').toBe(0);
    expect(host.lightStats!.lightOwedMs).toBeLessThan(5000);
    host.destroy();
  }, 120_000);
});

it('begins no round anew and throws no ray away for tiles of the kept sky, and asks again only past what is near', async () => {
  let sky: SkyKeeper | undefined;
  vi.spyOn(SkyPassage.prototype, 'next').mockReturnValue('sky');
  vi.spyOn(SkyKeeper.prototype, 'plan').mockImplementation(function (this: SkyKeeper) { sky = this; });
  const { host, show } = await standing();
  let nowMs = 1e6;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  slow(90);
  const renewed = vi.spyOn(packing, 'reprojectUniformWords'), asked: (typeof renewed.mock.calls)[number][] = [], { lightRestarts, lightRaysThrown } = host.lightStats!;
  for (let frame = 0; frame < 400 && !host.lightStats!.lightRounds; frame++) {
    nowMs += 16;
    if (frame % 15 === 14) sky!.turn++;
    renewed.mockClear();
    show();
    asked.push(...renewed.mock.calls.filter(call => call[14]?.length));
  }
  expect(host.lightStats!.lightRounds, 'a whole round comes while the sky grows').toBeGreaterThan(0);
  const rounds = host.lightStats!.lightRounds!;
  for (let frame = 0; frame < 500; frame++) { nowMs += 16; if (frame % 15 === 14) sky!.turn++; show(); }
  expect(host.lightStats!.lightRounds).toBeGreaterThan(rounds);
  expect(host.lightStats!.lightRestarts! - lightRestarts!).toBeLessThanOrEqual(1);
  expect(host.lightStats!.lightRaysThrown).toBe(lightRaysThrown);
  expect(asked.length).toBeGreaterThan(0);
  for (const call of asked) expect([call[15], call[17]! > 0]).toEqual([SKY_FROM_M, true]);
  host.destroy();
}, 60_000);

it('keeps the rays that ended on a world or passed an air that outshines every galaxy when a tile of the sky comes', () => {
  const words = 12, wide = 8, count = wide * wide, hits = new Float32Array(20 * count), rays = new Float32Array(words * count), flags = new Uint32Array(rays.buffer), before = new Float32Array(HISTORY_PIXEL_BYTES / 4 * count), was = new Uint32Array(before.buffer);
  const TRACED = 2, HISTORY = 4, OPAQUE = 16, WORLD_M = 1e7, limit = outshinesEveryGalaxyWm2Sr(valueOf(channelsOf(visibleBands))), still = [0, 0, 0] as const;
  // a dark world, a bright air, a dusk as dark as the night, and the night
  for (let i = 0; i < count; i++) {
    const x = i % wide, world = x < 2, light = x >= 2 && x < 4 ? 2 * limit : 1e-9, depthM = world ? WORLD_M : 1e38;
    if (world) hits.set([WORLD_M], 20 * i);
    rays.set([light, light, light, depthM, 1, 1, 1], words * i);
    flags[words * i + 11] = TRACED | HISTORY;
    before.set([light, light, light, depthM], HISTORY_PIXEL_BYTES / 4 * i);
    was[HISTORY_PIXEL_BYTES / 4 * i + 7] = HISTORY | (world ? OPAQUE : 0);
  }
  new WgslExec(new WgslParser().parse(reprojectCode())).dispatchWorkgroups('renewPicture', [1, 1, 1], {
    0: { 0: { uniform: packing.reprojectUniformWords(wide, wide, false, false, 10, 10, 0, true, still, still, still, still, 0, wide, [[0, 0, wide, wide]], SKY_FROM_M, true, limit) }, 1: before, 2: hits, 3: new Float32Array(words * count), 4: rays },
  });
  expect(Array.from({ length: wide }, (_, x) => (flags[words * x + 11]! & TRACED) !== 0)).toEqual([true, true, true, true, false, false, false, false]);
});

describe('a tile of the kept sky that comes with other news', () => {
  const place: PixelRect = [100, 60, 300, 200];
  const picture = async (news: { readonly ground?: true; readonly matter?: true; readonly places?: true; readonly turns?: true }, tile: boolean) => {
    let sky: SkyKeeper | undefined, nowMs = 1e6;
    vi.spyOn(SkyPassage.prototype, 'next').mockReturnValue('sky');
    vi.spyOn(SkyKeeper.prototype, 'plan').mockImplementation(function (this: SkyKeeper) { sky = this; });
    const { sim, host, show, comes, solid, camera } = await standing();
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const since = vi.spyOn(RenewedPlaces.prototype, 'since'), composed = vi.spyOn(packing, 'composeUniformWords'), renewed = vi.spyOn(packing, 'reprojectUniformWords');
    for (let i = 0; i < 400 && !host.lightStats?.lightRounds; i++) { nowMs += 16; show(); }
    slow(90);
    for (let i = 0; i < 5; i++) { nowMs += 16; show(); }
    const next = () => {
      nowMs += 16;
      composed.mockClear(); renewed.mockClear(); sim.dispatches.length = 0;
      show();
      const passes = sim.dispatches.map(({ label }) => label);
      return { binned: passes.filter(label => label === 'Project light primitives').length, rays: composed.mock.calls.map(([, first, count, , , live, , , , spread, area]) => [first, count, live, spread, area]), sky: renewed.mock.calls.filter(call => call[17]).length, renews: renewed.mock.calls.filter(call => call[14]).length, restarts: host.lightStats!.lightRestarts };
    };
    if (news.ground) solid.surfaceRevision = 'new';
    if (news.matter || news.places) comes(7);
    if (news.turns) Object.assign(camera, { flyPos: [0, 0, 1] });
    if (news.ground || news.matter) since.mockReturnValueOnce('goes on'); else if (news.places) since.mockReturnValueOnce([place]);
    if (tile) sky!.turn++;
    const [now, after] = [next(), next()];
    host.destroy();
    vi.restoreAllMocks();
    return { now, after };
  };
  it.each([['new ground', { ground: true }], ['new matter', { matter: true }], ['new ground and new matter', { ground: true, matter: true }], ['matter with a place of its own', { places: true }], ['an eye that moves', { turns: true }], ['nothing', {}]] as const)(
    'leaves out nothing that the picture does without it, beside %s', async (_, news) => {
      const plain = await picture(news, false), tiled = await picture(news, true), does = ({ binned, rays, restarts }: Awaited<ReturnType<typeof picture>>['now']) => ({ binned, rays, restarts });
      if (!('turns' in news) && !('ground' in news || 'matter' in news || 'places' in news)) expect(tiled.now.binned).toBe(0);
      else {
        expect(plain.now.binned, 'points are sorted for what has come').toBeGreaterThan(0);
        expect(does(tiled.now)).toEqual(does(plain.now));
      }
      expect(tiled.now.renews).toBeGreaterThanOrEqual(plain.now.renews);
      expect([plain.now.sky, plain.after.sky]).toEqual([0, 0]);
      const told = [tiled.now.sky > 0, tiled.after.sky > 0];
      expect(told, 'the picture that asks for the pixels of the sky').toEqual('turns' in news ? [false, false] : 'places' in news ? [false, true] : [true, false]);
    }, 120_000);
});

it('leaves the rays that end on a world seen from space when the dust between the planets joins the picture', () => {
  // source: universe/systems/laid/solar.ts, the main belt at 2.7 au is laid six times as far out; session/flight/shots.json sol-earth-space
  const AU_M = 1.496e11, EARTH_M = 6.371e6, limbM = Math.sqrt((EARTH_M + 1.21049e7) ** 2 - EARTH_M ** 2), half = 6 * 2.7 * AU_M;
  const view = { width: 960, height: 600, focalPx: 600 }, channels = valueOf(channelsOf(visibleBands)), places = new RenewedPlaces(new Set([1]));
  const picture = (joins: boolean) => {
    const one = new LightScene(view, visibleBands, channels);
    one.surfaceHits = createSurfaceHitGrid(8, 8);
    if (joins) one.add({ kind: 'custom-volume', address: 'dust', frame: 0, unitM: 1, hookId: 8, least: [-half, -half, -half], edge: 2 * half, params: [0, 0, 0, 0], blocks: [] });
    return places.since(one, undefined, () => 'yes');
  };
  picture(false);
  expect(picture(false)).toBe('goes on');
  expect(picture(true), 'the sky round the world is asked for again').toEqual([[0, 0, 960, 600]]);
  expect(places.behindM, 'and nothing of the world').toBeGreaterThan(limbM);
});
