// The starlight fill goes to the chip in slices (engine/volume/starlight.ts). On a made-up chip: none holds the chip up for
// long, not even once it turns slow; none is larger than the cap, whatever the clock says; the whole table is filled
// once; and nothing more is sent to a device that is lost.
import { afterEach, expect, it, vi } from 'vitest';
import { findScenario } from '../../src/makers/galaxy/presets';
import { generateProceduralSplats } from '../../src/makers/galaxy/procedural';
import { VT_IDENTITY } from '../../src/makers/galaxy/scene/placement';
import { GAS_PARAM_VEC4 } from '../../src/makers/galaxy/physics/dust/gas-maps';
import type { VtGasMaps } from '../../src/engine/volume/gas';
import { CELL_POINTS, GATHER_POINTS, SF_DIM, SLICE_POINTS, SlicePace, Starlight, starlightBudget } from '../../src/engine/volume/starlight';
import { madeUpGpu, type Slice } from './made-up-gpu';

const g = generateProceduralSplats(findScenario('milky_way')!.params), budget = starlightBudget(g.splats, g.count, 1);
const GROUPS = SF_DIM[0] * SF_DIM[1] * SF_DIM[2] / 64, CLOUDS = 40;
/** The work of a slice, in the points its cap is written in. */
const points = (s: Slice) => s.entry === 'gather' ? 64 * s.groups[0]! * CELL_POINTS[Math.min(s.job![2]!, 1)]!
  : 8 * 8 * 64 * (16 + CLOUDS) * s.groups[0]! * s.groups[1]!;

function filling(ms: (s: Slice) => number) {
  const gpu = madeUpGpu(ms), dev = gpu.device;
  vi.spyOn(performance, 'now').mockImplementation(gpu.now);
  const params = new Float32Array(4 * GAS_PARAM_VEC4);
  params[4 * (GAS_PARAM_VEC4 - 1)] = CLOUDS;
  const gas = { params: dev.createBuffer({ size: params.byteLength, usage: 0 }), maps: dev.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: 0 }),
    layers: [{ params, clouds: new Float32Array(16 * CLOUDS) }] } as unknown as VtGasMaps;
  const light = new Starlight(dev, {} as GPUBindGroupLayout);
  return { gpu, done: light.fill([{ ctx: g.structureCtx, place: VT_IDENTITY }], undefined, gas, budget, [], () => false) };
}
/** Every place of the table is filled once, in each of the three orders, and every column of the bake. */
function whole(slices: readonly Slice[]) {
  const cells = [0, 1, 2].map(() => new Uint8Array(GROUPS)), tiles = new Uint8Array(32 * 16);
  for (const { entry, groups, job } of slices) {
    if (entry === 'gather') for (let i = 0; i < groups[0]!; i++) cells[job![2]!]![job![0]! / 64 + i]!++;
    else for (let y = 0; y < groups[1]!; y++) for (let x = 0; x < groups[0]!; x++) tiles[32 * (job![0]! / 8 + y) + job![2]! / 8 + x]!++;
  }
  expect([...tiles, ...cells.flatMap(c => [...c])].every(n => n === 1)).toBe(true);
}
// They calculate for long without a pause, and the runner waits 60 s for an answer from this thread: let it answer between them.
afterEach(async () => { vi.restoreAllMocks(); await new Promise<void>(done => { setTimeout(done, 20); }); });

it('keeps slices short on a slow chip and fills the whole table once', async () => {
  // 0.6 ms for the smallest gather, 1.2 ms for a tile of the bake.
  const { gpu, done } = filling(s => points(s) * (s.entry === 'gather' ? 7.5e-7 : 5e-6));
  expect(await done).not.toBeNull();
  whole(gpu.slices);
  expect(Math.max(...gpu.slices.map(s => s.ms))).toBeLessThan(6);
});

it('makes slices smaller again when the chip turns slow', async () => {
  let since = 0;
  const { gpu, done } = filling(s => points(s) * (s.entry === 'gather' && s.job![0]! >= 12800 ? (since++, 6e-6) : 3e-7));
  const scene = await done;
  whole(gpu.slices);
  expect(since).toBeGreaterThan(0);
  // Twenty times slower: at most four slices at the old size a stretch, each half the one before, then back to the aim.
  const slow = gpu.slices.filter(s => s.entry === 'gather' && s.job![2] === 0 && s.job![0]! >= 12800);
  expect(slow[0]!.ms).toBeGreaterThan(20);
  slow.slice(1, 4).forEach((s, i) => expect(s.ms).toBeLessThanOrEqual(Math.max(slow[i]!.ms / 2, 5) + 1e-6));
  expect(Math.max(...slow.slice(4).map(s => s.ms))).toBeLessThan(10);
  expect(scene!.stats.longest).toBeCloseTo(Math.max(...gpu.slices.map(s => s.ms)), 6);
});

it('never sends more than the cap, even to a chip that seems to take no time', async () => {
  const { gpu, done } = filling(() => 0);
  await done;
  whole(gpu.slices);
  const most = Math.max(...gpu.slices.map(points));
  expect(most).toBeLessThanOrEqual(SLICE_POINTS);
  expect(most).toBeGreaterThan(SLICE_POINTS / 2);
  expect(GATHER_POINTS).toBeLessThanOrEqual(SLICE_POINTS / 8);
  for (const order of [0, 1, 2]) {
    const jobs = gpu.slices.filter(s => s.entry === 'gather' && s.job![2] === order);
    expect(Math.max(...jobs.map(points))).toBeLessThanOrEqual(GATHER_POINTS);
    expect(Math.max(...jobs.map(points)) + 64 * CELL_POINTS[Math.min(1, order)]!).toBeGreaterThan(GATHER_POINTS);
  }
});

it('stops at once when the device is lost, though the queue never answers again', async () => {
  let gpu!: ReturnType<typeof madeUpGpu>;
  const run = filling(s => { if (gpu.slices.length === 9) gpu.lose('hung'); return points(s) * 1e-7; });
  gpu = run.gpu;
  // Its work in flight is the tenth slice; the stand-in throws if anything is sent after.
  await expect(run.done).rejects.toThrow(/device was lost: hung/);
  expect(gpu.slices.length).toBe(10);
});

it('does not take a wait for other work for slow work', () => {
  const pace = new SlicePace(1000, 5);
  for (let i = 0; i < 12; i++) pace.took(pace.next(1e9), .1 * pace.next(1e9), 40);
  // Frames of 40 ms leave the fill a third of their time.
  expect(pace.next(1e9)).toBe(133);
  pace.took(133, 100);
  expect(pace.next(1e9)).toBeLessThanOrEqual(66);
  expect(pace.next(10)).toBe(10);
});

it('reads each galaxy\'s gas from the layer it is told, not from the one of its number', async () => {
  const gpu = madeUpGpu(), dev = gpu.device, sent: Uint32Array[] = [], write = dev.queue.writeBuffer.bind(dev.queue);
  dev.queue.writeBuffer = ((b: GPUBuffer, at: number, d: Float32Array<ArrayBuffer>) => { if (d.length === 248) sent.push(new Uint32Array(d.slice().buffer)); write(b, at, d); }) as typeof dev.queue.writeBuffer;
  // Layer 0 belongs to nobody of this scene and says something else.
  const layer = (clouds: number) => { const params = new Float32Array(4 * GAS_PARAM_VEC4); params[4 * (GAS_PARAM_VEC4 - 1)] = clouds; return { params, clouds: new Float32Array(16 * Math.max(clouds, 1)) }; };
  const gas = { params: dev.createBuffer({ size: 48 * GAS_PARAM_VEC4, usage: 0 }), maps: dev.createTexture({ size: [1, 1, 6], format: 'rgba16float', usage: 0 }), layers: [layer(7), undefined, layer(CLOUDS)] } as unknown as VtGasMaps;
  const light = new Starlight(dev, {} as GPUBindGroupLayout);
  expect(await light.fill([{ ctx: g.structureCtx, place: VT_IDENTITY }], undefined, gas, budget, [], () => false, false, [2])).not.toBeNull();
  expect(sent).toHaveLength(1); expect([sent[0]![240], sent[0]![244]]).toEqual([1, 2]);
  const bake = gpu.slices.filter(s => s.entry !== 'gather'); expect(bake.length).toBeGreaterThan(0); expect(new Set(bake.map(s => s.job![3]))).toEqual(new Set([CLOUDS]));
});

it('forgets the fast slices after a severe overrun even when the new cap is small', () => {
  const pace = new SlicePace(5, 5);
  for (let i = 0; i < 4; i++) pace.took(pace.next(20), 1);
  expect(pace.next(20)).toBe(5);
  pace.took(5, 24);
  pace.took(pace.next(20), 4.8 * pace.next(20));
  expect(pace.next(20)).toBe(1);
});
