import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../src/core/camera';
import { BareSelection } from '../../src/session/bare/selection';
import { DEBUG } from '../../src/engine/config/debug-overlay';
import { PRESETS } from '../../src/makers/galaxy/galaxy-presets';
import { FlatHost } from '../../src/engine/flat';
import type { GpuContext } from '../../src/engine/gpu/context';
import { Hosts, type FlatFrame } from '../../src/engine/hosts';
import { StageAround, type StageRequest } from '../../src/session/old-stage/around';
import { StageRenderer } from '../../src/session/old-stage/renderer';
import { bareParts } from '../../src/session/old-stage/parts';
import { GLYPHS } from '../../src/ui/dots';
import { flightFrames } from '../../src/universe/scene-frames';
import { simulated } from './bare-device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function flight() {
  const sim = simulated();
  const host = await FlatHost.create(sim.device, sim.canvas);
  const hosts = new Hosts<FlatFrame>();
  hosts.add(host);
  const gpu = { submitted: vi.fn(), lease: { device: sim.device } } as unknown as GpuContext;
  const flat = new StageRenderer(host, gpu, bareParts(GLYPHS), hosts);
  const world = new BareSelection(undefined, undefined, undefined, new StageAround());
  const visit = { address: 'a', params: PRESETS.spiral, paramsEpoch: 1, camera: defaultCamera(1512, 945),
    clock: { now: 0n }, debug: { ...DEBUG }, flightFrames: () => flightFrames(1) };
  const render = () => flat.render(visit, false, performance.now());
  function reply(i: number, blank = false) {
    const request = sim.sent[i]!;
    const stage: StageRequest = { ...request, empty: true, catalogue: new Float64Array(blank ? [] : [request.epoch!, 0, 0]) };
    const { result, transfer } = world.answer(stage);
    if (request.measure) result.memory = world.memory();
    sim.deliver(structuredClone(result, { transfer }));
  }
  render();
  reply(0);
  render();
  return { ...sim, visit, flat, render, reply };
}

it('keeps submitting the old rows in their own frame until the new epoch arrives', async () => {
  const { flat, visit, render, reply, submit } = await flight();
  const before = flat.host.view.rows.words.slice();
  visit.address = 'b';
  visit.paramsEpoch++;
  visit.camera.azDeg += 90;
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    render();
    expect(flat.ready).toBe(true);
    expect(flat.answer?.reading.eye.address).toBe('a');
    expect(flat.host.view.rows.words).toEqual(before);
    expect(flat.host.stats.marks).toBe(1);
    expect(submit).toHaveBeenCalledTimes(i + 2);
  }
  reply(1);
  expect(render().held).toBe(false);
  expect(flat.answer?.reading.eye.address).toBe('b');
  expect(flat.scene.marks.floats[0]).toBe(2);
  expect(flat.host.view.rows.words).not.toEqual(before);
  visit.paramsEpoch++;
  render();
  expect(flat.answer?.epoch).toBe(2);
  reply(2);
  render();
  expect(flat.answer?.epoch).toBe(3);
});

it('draws still frames without reserving a row and counts page, worker and device capacities on request', async () => {
  const { flat, visit, render, reply, sent, buffers, write } = await flight();
  const rows = [...flat.scene.groups, flat.host.view.rows];
  const before = rows.map(group => group.allocatedBytes);
  const count = buffers.mock.calls.length;
  write.mockClear();
  for (let i = 0; i < 10; i++) flat.render(visit, true, performance.now());
  expect(sent).toHaveLength(1);
  expect(flat.memory).toBeUndefined();
  expect(buffers).toHaveBeenCalledTimes(count);
  expect(rows.map(group => group.allocatedBytes)).toEqual(before);
  expect(write).not.toHaveBeenCalled();
  flat.measureMemory();
  render();
  expect(sent[1]?.measure).toBe(true);
  reply(1);
  render();
  expect(flat.memory?.workerRows).toBeGreaterThan(0);
  expect(flat.memory?.pageRows).toBeGreaterThan(0);
  expect(flat.memory?.flat).toBe(flat.host.bytes);
  expect(flat.memory?.flat).toBeGreaterThan(0);
});

it('sends the latest moving eye when a reply lands, without waiting for another page frame', async () => {
  const { flat, visit, render, sent, reply } = await flight();
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
    visit.camera.azDeg++;
    render();
  }
  expect(sent).toHaveLength(2);
  reply(1);
  expect(sent).toHaveLength(3);
  expect(sent[2]!.camera.azDeg).toBe(visit.camera.azDeg);
  reply(2);
  render();
  expect(flat.numbers.replies).toBe(3);
  expect(flat.numbers.skipped).toBe(4);
  expect(sent).toHaveLength(3);
});

it('keeps the old picture if the new catalogue answers before it has cells', async () => {
  const { flat, visit, render, reply } = await flight();
  visit.paramsEpoch++;
  visit.address = 'b';
  render();
  reply(1, true);
  expect(render().waiting).toBe(true);
  expect(flat.answer?.reading.eye.address).toBe('a');
  expect(flat.host.stats.marks).toBe(1);
  visit.camera.azDeg++;
  render();
  reply(2);
  expect(render().held).toBe(false);
  expect(flat.answer?.reading.eye.address).toBe('b');
  expect(flat.scene.marks.floats[0]).toBe(2);
});
