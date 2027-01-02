import { expect, it, vi } from 'vitest';
import { LIGHT_ROUNDS } from '../../../../../../src/engine/render/picture/work-bounds';
import type { PackedMatter } from '../../../../../../src/engine/render/picture/pack';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { GALAXY_HOOK } from '../../../../../../src/engine/render/volume/galaxies/part';
import { SkyKeeper, type SkyFrame } from '../../../../../../src/engine/render/volume/kept-sky/keeper.gpu';
import { SkyPassage } from '../../../../../../src/engine/render/volume/kept-sky/passage';
import { KEPT_SKY_HOOK } from '../../../../../../src/engine/render/volume/kept-sky/part';
import { VIEW_FLOATS } from '../../../../../../src/engine/render/volume/kept-sky/tile-picture';
import { finerFits, finerRooms, NO_FINER, SKY_FROM_M, skySlots, skyVolume, type FinerRooms } from '../../../../../../src/engine/render/volume/kept-sky/volume';
import { strictGpuDevice } from '../../picture/strict-device';

const UNIT_M = 1e20, FRAMES_A_ROUND = 6;
async function open(slots = 1024, finer: FinerRooms = [slots - 6, 0]) {
  const { device } = strictGpuDevice({ stats: { lit: 1, totalSamples: 1, maxSamples: 1, refWm2Sr: 1 } }), kinds = ['uniform', 'read-only-storage', 'read-only-storage', 'read-only-storage', 'storage', 'read-only-storage', 'storage', 'read-only-storage', 'read-only-storage'] as const;
  const layout = device.createBindGroupLayout({ label: 'Compose', entries: kinds.map((type, binding) => ({ binding, visibility: 4, buffer: { type, hasDynamicOffset: binding === 0 } })) });
  const volumes = new VolumeStore(), volume = skyVolume('here', 0, UNIT_M, 5, slots, finer), primitives = new Float32Array(40);
  for (const block of volume.blocks!) volumes.place(block);
  volumes.settle();
  primitives[24] = UNIT_M;
  const matter = { customFirst: 0, primitives, customBlocks: [{ hookId: GALAXY_HOOK, frame: 0, keys: [] }, { hookId: KEPT_SKY_HOOK, frame: 0, keys: volume.blocks!.map(({ key }) => key) }] } as unknown as PackedMatter;
  const buffer = device.createBuffer({ size: 16 * volumes.vec4s, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), prims = device.createBuffer({ size: 640, usage: GPUBufferUsage.STORAGE }), skies = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
  const march = device.createComputePipeline({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), compute: { module: device.createShaderModule({ code: '@compute @workgroup_size(8, 8, 1)\nfn composeTile() {}' }), entryPoint: 'composeTile' } });
  const keeper = new SkyKeeper(device, layout, vi.fn(), slots);
  keeper.open();
  let nowS = 0;
  const go = (x = 0, more: Partial<SkyFrame> = {}, sends = true) => {
    const views = new Float32Array(VIEW_FLOATS);
    views.set([x, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 20, 0, 0, -1, 1, -1, 0, 0, 0]);
    nowS += 0.05;
    keeper.plan({ matter, views, focalPx: 20, width: 32, height: 18, volumes, buffer, light: 'a', nowS, makes: true, whole: true, ...more });
    if (!sends) return;
    const encoder = device.createCommandEncoder();
    keeper.encode(encoder, { matter, views, focalPx: 20, width: 32, height: 18, volumes, buffer, light: 'a', nowS, makes: true, whole: true, ...more }, march, prims, skies);
    device.queue.submit([encoder.finish()]);
  };
  go();
  await vi.waitFor(() => { go(); expect(keeper.stats.tiles).toBeGreaterThan(0); });
  // source: OURS, the room of the finer tiles is laid behind what stands, as a later table of the picture is
  const comes = (...finer: FinerRooms): PackedMatter => {
    const blocks = skyVolume('here', 0, UNIT_M, 5, slots, finer).blocks!;
    for (const block of blocks) volumes.place(block);
    volumes.settle();
    return { ...matter, customBlocks: [matter.customBlocks[0]!, { ...matter.customBlocks[1]!, keys: blocks.map(({ key }) => key) }] };
  };
  return { keeper, go, matter, comes };
}

it('shows the kept sky once it covers every direction, adds rounds while the eye stands, and then rests', async () => {
  const { keeper, go } = await open();
  expect(keeper.shows).toBe(true);
  for (let i = 0; i < 24 * FRAMES_A_ROUND; i++) go();
  expect(keeper.shows).toBe(true);
  expect(keeper.pipeline).toBeDefined();
  for (let i = 0; i < 24 * LIGHT_ROUNDS * FRAMES_A_ROUND; i++) go();
  const { rays } = keeper.stats;
  for (let i = 0; i < 20; i++) go();
  expect(keeper.stats.rays).toBe(rays);
});
it('makes tiles anew once the eye has gone half a pixel, and goes on showing them', async () => {
  const { keeper, go } = await open();
  for (let i = 0; i < 24 * LIGHT_ROUNDS * FRAMES_A_ROUND; i++) go();
  const { rays } = keeper.stats, half = SKY_FROM_M / UNIT_M * 0.5 / 20;
  go(0.9 * half);
  expect(keeper.stats.rays).toBe(rays);
  go(1.2 * half);
  expect(keeper.stats.rays).toBeGreaterThan(rays);
  expect(keeper.shows).toBe(true);
});
it('sends no dispatch with more rays than the picture sends through a galaxy, and few in a frame', async () => {
  const { keeper, go } = await open();
  for (let i = 0; i < 50; i++) {
    const { rays } = keeper.stats;
    go();
    expect(keeper.stats.rays - rays).toBeLessThanOrEqual(1024);
  }
});
it('covers the view with coarser tiles where the device has little room', async () => {
  const { keeper, go } = await open(skySlots(16 << 20));
  for (let i = 0; i < 40 * FRAMES_A_ROUND; i++) go(0, { focalPx: 935, width: 1920, height: 1080 });
  expect(keeper.shows).toBe(true);
  expect(keeper.stats.level).toBeLessThan(5);
  expect(keeper.stats.coveredMs).toBeGreaterThan(0);
  expect(keeper.chipBytes).toBeLessThan(8 << 20);
  expect(skySlots(128 << 20)).toBeLessThan(1024);
  expect(skySlots(2 ** 30)).toBe(1024);
});
it('makes only the coarsest sky until every pixel has had its first ray, and shows no galaxy marched live', async () => {
  const { keeper, go } = await open();
  for (let i = 0; i < 20 * FRAMES_A_ROUND; i++) go(0, { whole: false, focalPx: 935, width: 1920, height: 1080 });
  expect(keeper.shows).toBe(true);
  expect(keeper.covered).toBe(true);
  expect(keeper.stats.tiles).toBeLessThanOrEqual(6);
  const { tiles } = keeper.stats;
  for (let i = 0; i < 20 * FRAMES_A_ROUND; i++) go(0, { focalPx: 935, width: 1920, height: 1080 });
  expect(keeper.stats.tiles).toBeGreaterThan(tiles);
});
it('makes nothing while a new table is on its way, and lets go outside a system', async () => {
  const { keeper, go, matter } = await open(), { rays } = keeper.stats;
  go(0, { makes: false });
  expect(keeper.stats.rays).toBe(rays);
  go(0, { matter: { ...matter, customBlocks: matter.customBlocks.slice(0, 1) } });
  expect(keeper.shows).toBe(false);
});
it('hands an eye that flew in over to the kept sky only when all six coarsest tiles stand, and one that opened there at once', async () => {
  const { keeper, go } = await open(), flown = new SkyPassage(), opened = new SkyPassage(), at = { leaps: false, galaxyShown: false, whole: false, program: false };
  flown.next({ ...at, inSystem: false, galaxyShown: true });
  keeper.drop();
  const ways: string[] = [];
  for (let i = 0; i < 20 * FRAMES_A_ROUND; i++) {
    const now = { ...at, inSystem: true, program: !!keeper.pipeline, whole: keeper.complete };
    ways.push(flown.next(now));
    expect(ways.at(-1)).toBe(keeper.complete ? 'sky' : 'live');
    expect(opened.next(now)).toBe('sky');
    go(0, { whole: false, focalPx: 935, width: 1920, height: 1080 });
  }
  expect(ways[0]).toBe('live');
  expect(ways.at(-1)).toBe('sky');
  expect(keeper.stats.tiles).toBe(6);
});
it('begins with room for the six coarsest tiles alone, and keeps them when the room for the finer comes', async () => {
  const { keeper, go, comes } = await open(1024, NO_FINER), view = { focalPx: 935, width: 1920, height: 1080 }, small = keeper.chipBytes;
  for (let i = 0; i < 20 * FRAMES_A_ROUND; i++) go(0, view);
  expect(keeper.complete).toBe(true);
  expect(keeper.stats.tiles).toBe(6);
  const matter = comes(160, 0);
  go(0, { ...view, matter });
  expect(keeper.complete, 'no tile of the coarse sky is lost').toBe(true);
  expect(keeper.shows).toBe(true);
  for (let i = 0; i < 20 * FRAMES_A_ROUND; i++) go(0, { ...view, matter });
  expect(keeper.stats.tiles).toBeGreaterThan(6);
  expect(keeper.stats.level, 'a texel of 2.9 pixels').toBe(3);
  expect(keeper.stats.tiles).toBeLessThanOrEqual(166);
  expect(keeper.chipBytes - small).toBeGreaterThan(10e6);
  expect(keeper.chipBytes - small).toBeLessThan(13e6);
  expect(small).toBeLessThan(8e6);
});
it('takes for the finer tiles what is left in the table, and never makes it grow', () => {
  const MB = 1e6, rooms = ([room, held]: readonly [number, number]) => finerFits(room * MB, held * MB, 1024) * 16 * 68 * 68 / MB;
  expect(rooms([201, 180])).toBeGreaterThan(19);
  for (const [room, held] of [[201, 180], [201, 138], [268, 257], [512, 138]] as const) expect(rooms([room, held])).toBeLessThanOrEqual(room - held);
  expect(finerFits(201 * MB, 199 * MB, 1024)).toBe(0);
  expect(finerFits(1e9, 0, 1024)).toBe(1018);
  expect(finerFits(1e9, 0, 6)).toBe(0);
});
it('takes more room that comes free later beside what stands, and loses no tile for it', async () => {
  const { keeper, go, comes } = await open(1024, NO_FINER), view = { focalPx: 935, width: 1920, height: 1080 };
  const run = (matter: PackedMatter) => { for (let i = 0; i < 40 * FRAMES_A_ROUND; i++) go(0, { ...view, matter }); };
  run(comes(64, 0));
  const { tiles, level } = keeper.stats, later = comes(64, 400);
  expect(level).toBe(2);
  go(0, { ...view, matter: later });
  expect(keeper.stats.tiles).toBeGreaterThanOrEqual(tiles);
  expect(keeper.covered).toBe(true);
  run(later);
  expect(keeper.stats.level).toBe(4);
  expect(keeper.stats.tiles, 'tiles lie in the room that came later').toBeGreaterThan(70);
});
it('looks for more room only until it has come once, and only where it doubles what stands', () => {
  const TILE = 16 * 68 * 68, rooms = (had: FinerRooms, free: number) => finerRooms(had, free * TILE, 0, 1024);
  expect(rooms(NO_FINER, 40)).toEqual(NO_FINER);
  expect(rooms(NO_FINER, 160)).toEqual([160, 0]);
  expect(rooms([160, 0], 159)).toEqual([160, 0]);
  expect(rooms([160, 0], 300)).toEqual([160, 300]);
  expect(rooms([160, 300], 900)).toEqual([160, 300]);
  expect(rooms([700, 0], 5000)).toEqual([700, 318]);
  expect(rooms([1018, 0], 5000)).toEqual([1018, 0]);
});
it('has its six tiles within two seconds of pictures beside a world that is renewed again and again, and lights that are still being measured', async () => {
  const { keeper, go, matter } = await open(1024, NO_FINER);
  keeper.drop();
  let pictures = 0;
  for (; pictures < 120 && !keeper.complete; pictures++) {
    const primitives = matter.primitives.slice();
    primitives[7] = -1 / (2 + pictures);
    go(0, { matter: { ...matter, primitives }, whole: false, light: 'measured ' + Math.floor(pictures / 25), makes: pictures % 20 > 4, focalPx: 935, width: 1920, height: 1080 });
  }
  expect(keeper.complete).toBe(true);
  expect(pictures).toBeLessThan(120);
});
it('tells a picture at rest that a tile is owed, until none is', async () => {
  const { keeper, go } = await open(6);
  keeper.drop();
  go(0, {}, false);
  expect(keeper.working).toBe(true);
  for (let i = 0; i < 12 * LIGHT_ROUNDS * FRAMES_A_ROUND; i++) go();
  go(0, {}, false);
  expect(keeper.working).toBe(false);
});
