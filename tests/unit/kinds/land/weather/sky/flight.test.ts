import { afterEach, expect, it, vi } from 'vitest';
import { dirAsked } from '../../../../../../src/core/math/geometry/direction';
import { spin, type Vector3 } from '../../../../../../src/core/math/vec';
import { GpuMemoryTracker } from '../../../../../../src/engine/render/gpu/memory/tracker.gpu';
import { freeRetired } from '../../../../../../src/engine/render/gpu/memory/retired.gpu';
import { SKY_BUFFER_BYTES } from '../../../../../../src/engine/render/memory/room';
import { MatterBuffers } from '../../../../../../src/engine/render/picture/matter-stage.gpu';
import { PointPlaces } from '../../../../../../src/engine/render/picture/point-places';
import { SkyWork } from '../../../../../../src/engine/render/picture/sky-work.gpu';
import { onceIfLarge, StoredTable } from '../../../../../../src/engine/render/picture/stored-table';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock } from '../../../../../../src/engine/render/volume/clouds/block';
import { reserveSky } from '../../../../../../src/engine/render/volume/clouds/reserve';
import { finerPage, residentSky } from '../../../../../../src/engine/render/volume/clouds/resident';
import type { VolumeBoundRecord, VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';
import { Passing } from '../../../../../../src/engine/run/level/passing';
import { FINE } from '../../../../../../src/kinds/land/weather/columns/pages';
import { spanCount } from '../../../../../../src/kinds/land/weather/march/sky';
import { GLOBE_WIDE, LAND_FIELDS } from '../../../../../../src/kinds/land/weather/sky/globe';
import type { SkyInputs } from '../../../../../../src/kinds/land/weather/sky/inputs';
import { TOP_KM } from '../../../../../../src/kinds/land/weather/sky/maker';
import { skyWriter } from '../../../../../../src/kinds/land/weather/sky/lay.gpu';
import { BILLOW_SIDE, BLURRED_SIDE } from '../../../../../../src/kinds/land/weather/sky/layer';
import { lastSharp, needsLumps, setAt, skyPlan, texelFor } from '../../../../../../src/kinds/land/weather/sky/plan';
import { boundOf } from '../../../../../../src/kinds/land/weather/sky/prepare';
import { skyTurns } from '../../../../../../src/kinds/land/weather/sky/turns';
import { recording } from '../../../../helpers/gpu';
import { valueOf } from '../../../../names/value';

afterEach(() => vi.unstubAllGlobals());

const limit = 512 << 20, mib = 1 << 20;
// source: shots.json, 1920 by 1080. SkyMaker.make and packSkyBuffers, steady 96-wide climate sample with Waters from sky/weather.ts, hours 55 + 1/6 and 55 + 2/6, page bytes.
const earth = { radiusKm: 6371, heightKm: 12104.9, lensDeg: 40, spot: ['-10.99', '39.57'], packedBytes: [78268800, 78245440] };
const low = { ...earth, heightKm: 637.1, lensDeg: 50, packedBytes: [0, 0] };
const mars = { radiusKm: 3389.372, heightKm: 6439.807, lensDeg: 40, spot: ['4.04', '19.32'], packedBytes: [50118320, 50106960] };

function inputFor({ radiusKm, heightKm, lensDeg, spot }: typeof earth, hours: number, sharp?: number) {
  const view = { set: setAt(heightKm), roomy: true }, focalPx = 540 / Math.tan(lensDeg * Math.PI / 360);
  const seen = { ...view, texelKm: texelFor(view, radiusKm, heightKm / focalPx) };
  const plan = skyPlan({ ...seen, sharp: sharp ?? lastSharp(seen, radiusKm) }, radiusKm);
  const eye: Vector3 = [...valueOf(dirAsked(spot))], along = (km: number) => spin(eye, [0, 0, 1], km / radiusKm);
  const sheets = plan.pages.map(({ size, halfKm, aheadKm }) => ({ size, halfKm, c: along(aheadKm), words: new Uint32Array(), spans: new Float32Array() }));
  const vols = plan.depths.map(({ cells, levels, halfKm, topKm, aheadKm }) => ({ c: along(aheadKm), halfKm, topKm, nx: cells, nz: levels, depths: new Float32Array() }));
  const billows = new Float32Array(2 * (needsLumps(seen) ? BILLOW_SIDE : BLURRED_SIDE) ** 3);
  const sky = { radiusKm, topKm: TOP_KM, hours, eyeDir: eye, flowKmH: [0, 0, 0] as Vector3, starDir: eye, sheets, vols, billows, isHalved: true as const };
  const { fineWide } = plan;
  const input: SkyInputs = {
    ...reserveSky(boundOf(sky), spanCount), hours, eye, star: eye, radiusKm, fineWide, landWide: GLOBE_WIDE,
    sheets: sheets.map(({ c, halfKm, size }) => ({ c, half: halfKm, size })),
    vols: vols.map(({ c, halfKm, nx, nz, topKm }) => ({ c, half: halfKm, cells: nx, levels: nz, top: topKm })),
    fine: new Float32Array(fineWide ** 2 / 2 * FINE), land: new Float32Array(GLOBE_WIDE ** 2 / 2 * LAND_FIELDS),
    storms: [], windows: [], grown: { storms: [] },
  };
  return input;
}

function byHand({ parts, header, layout, record }: SkyInputs, id: number, packedBytes: number): VolumeBoundRecord {
  const pageWords = layout.pages.reduce((n, page) => n + page.firstSpan - page.firstWord, 0);
  const fields = header - pageWords;
  const extras = [record.extras![0] as Float32Array, new Float32Array(packedBytes / 4 || pageWords),
    parts[0]!.data, parts[1]!.data, new Float32Array(fields)].map((data, i) => onceIfLarge(data).once
    ? new StoredTable({ key: 'table/' + id + '/' + i, revision: 0, data }) : data);
  return { ...record, extras };
}

function counted() {
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8 });
  const device = recording<GPUDevice>({
    features: new Set(), limits: { maxStorageBufferBindingSize: limit, maxBufferSize: limit },
    createBuffer: ({ label, size }: GPUBufferDescriptor) => ({ label, size, destroy() {} }),
    createTexture: () => ({}), createShaderModule: () => ({}),
    createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }),
    pushErrorScope() {}, popErrorScope: async () => null, createBindGroup: () => ({}),
    createCommandEncoder: () => ({
      beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }),
      copyBufferToBuffer(from: GPUBuffer, start: number, to: GPUBuffer, offset: number, bytes: number) {
        expect(from !== to && start + bytes <= from.size && offset + bytes <= to.size).toBe(true);
      },
      finish() {},
    }),
    queue: { writeBuffer() {}, submit() {}, onSubmittedWorkDone: async () => {} },
  });
  const memory = new GpuMemoryTracker(device);
  return { memory, device };
}

async function flight(chip: boolean, shot: typeof earth) {
  const { device, memory } = counted(), work = new SkyWork(device), buffers = new MatterBuffers(device);
  const points = new PointPlaces(16), volumes = new VolumeStore(), index = new Uint32Array(4);
  const turns = skyTurns(), passing = new Passing(), held = new Set<number>();
  volumes.staged = true;
  buffers.skyWork = () => work;
  let next = 0, revision = 0, dateIndex = 0;
  function picture(records: readonly VolumeBoundRecord[]) {
    const { block } = valueOf(cloudBlock({ volumes: records } as VolumeSpace, 'sky', ++revision))!;
    buffers.chooseSkies(volumes, [{ blocks: [block] }]);
    const pack = () => {
      volumes.begin();
      volumes.place(block);
      volumes.end();
    };
    pack();
    if (16 * volumes.sky.vec4s > buffers.skyLimitBytes) { volumes.sky.clear(); pack(); }
    expect(16 * volumes.sky.vec4s <= SKY_BUFFER_BYTES).toBe(true);
    points.arrange([], 10);
    buffers.begin(points, volumes, index, limit, passing.nowS);
    while (!buffers.send(points, volumes, index, Infinity)) continue;
    buffers.settle(points, volumes, passing.nowS);
    expect(16 * volumes.sky.vec4s <= buffers.skies!.size).toBe(true);
    for (const _ of volumes.sky.writes()) continue;
    freeRetired(device);
    for (const id of held) if (!records.some(record => record.resident?.some(range => range.id === id))) {
      work.release(id);
      held.delete(id);
    }
  }
  let last: VolumeBoundRecord | undefined;
  async function visit(where: typeof earth, sharp?: number) {
    const input = inputFor(where, 55 + (1 + dateIndex) / 6, sharp), id = ++next;
    let record: VolumeBoundRecord;
    if (chip) {
      const view = { ahead: input.eye.map(x => -x), eyeKm: input.eye.map(x => x * (input.radiusKm + where.heightKm)), halfAngleCos: 0.8 };
      const beside = last?.resident?.map(range => range.id);
      valueOf(await work.lay(async d => skyWriter(d), id, { input, view, beside }, new AbortController().signal, index => {
        const preview = last && finerPage(last, residentSky(input, id), index);
        if (preview) picture(turns.of('world', preview, passing.frame(passing.nowS + 1 / 60), true).volumes);
      }));
      held.add(id);
      record = residentSky(input, id);
    } else record = byHand(input, id, sharp === undefined ? where.packedBytes[dateIndex]! : 0);
    last = record;
    let before: readonly VolumeBoundRecord[] | undefined;
    for (let i = 0; i < 32; i++) {
      const { volumes: shown, share } = turns.of('world', record, passing.frame(passing.nowS + 1 / 60), true);
      if (shown !== before) picture(shown);
      before = shown;
      if (share === 1) break;
    }
    await device.queue.onSubmittedWorkDone();
    await Promise.resolve();
    if (chip) {
      expect(buffers.skies).toBe(work.slot(id)!.buffer);
      expect(held.size).toBe(1);
      expect(memory.byLabel().find(row => row.label === 'Skies')?.count).toBe(1);
    }
    return { used: 16 * volumes.sky.vec4s, reserved: buffers.skies!.size, live: memory.liveBytes, peak: memory.peakBytes };
  }
  await visit(shot, 0);
  const space = await visit(shot);
  memory.resetPeak();
  dateIndex++;
  await visit(shot, 0);
  const date = await visit(shot);
  memory.resetPeak();
  async function orbit(where: typeof low) {
    await visit(where, 2);
    return visit(where);
  }
  let approach, lowDate;
  if (shot === earth) {
    await orbit({ ...low, heightKm: 2900 });
    approach = await orbit(low);
    memory.resetPeak();
    dateIndex = 0;
    lowDate = await orbit(low);
  }
  buffers.destroy();
  work.destroy();
  await device.queue.onSubmittedWorkDone();
  await Promise.resolve();
  expect(memory.liveBytes).toBe(0);
  return { space, date, approach, lowDate };
}

it('binds the written sky and limits extra working storage through a date and descent', async () => {
  for (const shot of [earth, mars]) {
    const hand = await flight(false, shot), chip = await flight(true, shot);
    console.log(shot.radiusKm, { hand, chip });
    for (const step of ['space', 'date', 'approach', 'lowDate'] as const) {
      const made = chip[step];
      if (!made) continue;
      expect(made.live <= hand[step]!.live + 16 * mib).toBe(true);
      expect(made.peak <= hand[step]!.peak + 16 * mib).toBe(true);
    }
  }
}, 60000);

it('keeps two worlds at different offsets and carries the smaller one when the picture grows', async () => {
  const { device, memory } = counted(), work = new SkyWork(device), buffers = new MatterBuffers(device);
  const points = new PointPlaces(16), volumes = new VolumeStore(), index = new Uint32Array(4);
  volumes.staged = true;
  buffers.skyWork = () => work;
  const sketches = [inputFor(earth, 48, 0), inputFor(mars, 48, 0)];
  for (const [id, input] of sketches.entries()) {
    const view = { ahead: input.eye, eyeKm: input.eye, halfAngleCos: 1 };
    valueOf(await work.lay(async d => skyWriter(d), id, { input, view }, new AbortController().signal, () => {}));
  }
  expect(work.slot(0)!.buffer).toBe(work.slot(1)!.buffer);
  expect(work.slot(1)!.firstWord >= sketches[0]!.words).toBe(true);
  const picture = (records: VolumeBoundRecord[]) => {
    const blocks = records.map((record, i) => valueOf(cloudBlock({ volumes: [record] } as VolumeSpace, String(i), 1))!.block);
    buffers.chooseSkies(volumes, [{ blocks }]);
    volumes.begin();
    for (const block of blocks) volumes.place(block);
    volumes.end();
    expect(16 * volumes.sky.vec4s <= buffers.skyLimitBytes).toBe(true);
    points.arrange([], 10);
    buffers.begin(points, volumes, index, limit);
    while (!buffers.send(points, volumes, index, Infinity)) continue;
    buffers.settle(points, volumes);
    freeRetired(device);
  };
  const records = sketches.map((input, id) => residentSky(input, id));
  picture(records);
  const former = work.slot(1)!.buffer;
  picture([byHand(inputFor(earth, 48), 2, earth.packedBytes[0]!), records[1]!]);
  expect(work.slot(1)!.buffer !== former).toBe(true);
  expect(work.slot(1)!.buffer).toBe(buffers.skies);
  work.release(0);
  work.release(1);
  await device.queue.onSubmittedWorkDone();
  await Promise.resolve();
  expect(memory.byLabel().find(row => row.label === 'Skies')?.count).toBe(1);
  buffers.destroy();
  work.destroy();
  await device.queue.onSubmittedWorkDone();
  await Promise.resolve();
  expect(memory.liveBytes).toBe(0);
});

it('publishes a sheet early only beside the other sheets in its picture buffer', async () => {
  const { device, memory } = counted(), work = new SkyWork(device);
  const input = inputFor({ ...low, heightKm: 2900 }, 48, 0);
  const view = { ahead: input.eye, eyeKm: input.eye, halfAngleCos: 1 };
  const pages: number[] = [];
  for (const [id, beside] of [[], [0], [0, 99]].entries()) {
    valueOf(await work.lay(async d => skyWriter(d), id, { input, view, beside }, new AbortController().signal, () => pages.push(id)));
    expect(work.slot(id)!.buffer).toBe(work.slot(0)!.buffer);
  }
  expect(pages).toEqual([1]);
  work.destroy();
  await device.queue.onSubmittedWorkDone();
  await Promise.resolve();
  expect(memory.liveBytes).toBe(0);
});
