import { recording } from '../recording';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { workerFaults } from '../../../../../../src/core/workers/spawn';
import { allowReload, safeArea, takeState } from '../../../../../../src/engine/render/gpu/recovery/restore';
import { GpuMemoryTracker } from '../../../../../../src/engine/render/gpu/memory/tracker.gpu';
import { GpuClock } from '../../../../../../src/engine/render/gpu/memory/march';
import { Lease } from '../../../../../../src/engine/render/gpu/lease.gpu';
import { Faults } from '../../../../../../src/engine/render/gpu/recovery/faults';
import { askDevice, startDevice, takeDevice } from '../../../../../../src/engine/render/gpu/request.gpu';
import { FlatTime } from '../../../../../../src/engine/render/debug-picture/time.gpu';
import { FilmPass } from '../../../../../../src/engine/render/film/pass.gpu';
import { BentLayer } from '../../../../../../src/engine/render/light/lens/view/layer.gpu';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('GPUMapMode', { READ: 1 });
  vi.stubGlobal('GPUBufferUsage', {});
  vi.stubGlobal('GPUTextureUsage', {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function denied(): never { throw Error('permission denied'); }
const saved = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const reported = (text: string) => expect(workerFaults.join('\n')).toContain(text);

it('never reloads on unreadable or unwritable history and reports a refused removal', () => {
  expect(allowReload(1, { ...saved, getItem: denied })).toBe(false);
  expect(allowReload(2, { ...saved, setItem: denied })).toBe(false);
  expect(takeState({ ...saved, getItem: () => '#once', removeItem: denied })).toBeNull();
  for (const action of ['read', 'write', 'remove']) reported('Could not ' + action + ' graphics recovery settings');
});

it('recognises bad records even when they are valid JSON', () => {
  expect(safeArea('phone', { ...saved, getItem: () => '{"phone":{"area":"high","t":1}}' }, 2)).toBeNull();
  reported('recovery settings are damaged');
  expect(allowReload(1, { ...saved, getItem: () => '{' })).toBe(false);
});

it('warns when memory hooks are denied', () => {
  const device = recording<GPUDevice>({ createBuffer: () => Object.freeze({ destroy() {} }), createTexture() {} });
  const tracker = new GpuMemoryTracker(device);
  device.createBuffer({ size: 1, usage: 0 });
  expect(tracker.active).toBe(false);
  reported('Released graphics memory cannot be measured');
  expect(new GpuMemoryTracker(Object.freeze(device)).active).toBe(false);
  reported('Graphics memory use cannot be measured');
});

it('names the failed request and reports a refused early build', async () => {
  const requestAdapter = vi.fn().mockRejectedValueOnce(Error('gone')).mockResolvedValueOnce(null);
  vi.stubGlobal('navigator', { gpu: { requestAdapter } });
  expect(await askDevice(0, false)).toMatchObject({ ok: false, error: { kind: 'adapter', cause: Error('gone') } });
  expect(await askDevice(0, false)).toMatchObject({ ok: false, error: { kind: 'no-adapter' } });
  const adapter = { limits: {}, features: new Set(), requestDevice: vi.fn().mockRejectedValueOnce(Error('lost')).mockResolvedValue({}) };
  requestAdapter.mockResolvedValue(adapter);
  expect(await askDevice(0, false)).toMatchObject({ ok: false, error: { kind: 'device', cause: Error('lost') } });
  startDevice(denied);
  await takeDevice();
  await Promise.resolve();
  reported('graphics device could not be prepared');
});

it('identifies the pass and reports failed scope inspection', async () => {
  const guard = new Faults().guard((_, f) => f(), () => {});
  expect(guard.run('stars', denied)).toMatchObject({ ok: false, error: { kind: 'encode', pass: 'stars' } });
  const fail = vi.fn();
  const lease = new Lease(recording<GPUDevice>({ pushErrorScope() {}, popErrorScope: denied }), 0, fail);
  expect(lease.scope('nebula', () => 1)).toEqual({ ok: true, value: 1 });
  await lease.settled();
  expect(fail.mock.calls[0]![0].message).toContain('Could not check graphics errors');
});

it('releases rejected submissions without counting a fast frame', async () => {
  const budget = new GpuClock(() => 0);
  budget.track(Promise.reject(Error('lost')), 'frame', 10);
  await Promise.resolve();
  expect(budget.inFlightMs).toBe(0);
  reported('Graphics work did not finish');
});

it('notifies a waiting measurement and clears stale readings on map failure', async () => {
  const ready = vi.fn(), buffer = { mapAsync: async () => denied(), destroy: vi.fn() };
  const device = recording<GPUDevice>({ createQuerySet() {}, createBuffer: () => buffer, queue: { submit() {} },
    createCommandEncoder: () => ({ copyBufferToBuffer() {}, finish() {} }) });
  const timing = new FlatTime(device);
  timing.begin(1);
  timing.eachMs.push(1);
  timing.measure(1, ready);
  await timing.pending;
  expect([timing.ms, timing.available, timing.eachMs]).toEqual([null, true, []]);
  expect(ready).toHaveBeenCalledOnce();
  reported('Could not read graphics timings');
  const film: FilmPass = Object.assign(Object.create(FilmPass.prototype), { device, metered: [1, 1, 1] });
  film.pollMeter(1);
  await vi.waitFor(() => expect(buffer.destroy).toHaveBeenCalledOnce());
  expect(film.metered).toBeNull();
  reported('The film meter could not be read');
});

it('says nothing of readings cancelled when their device goes away', async () => {
  const before = workerFaults.length, cancel = async () => { throw new DOMException('Buffer was unmapped', 'AbortError'); };
  const buffer = { mapAsync: cancel, destroy() {} }, ready = vi.fn(), fail = vi.fn();
  const device = recording<GPUDevice>({ createQuerySet() {}, createBuffer: () => buffer });
  const timing = new FlatTime(device);
  timing.begin(1);
  timing.measure(1, ready);
  await timing.pending;
  expect([timing.ms, timing.available]).toEqual([null, true]);
  expect(ready).toHaveBeenCalledOnce();
  expect(await new Lease(device, 0, fail).map(recording<GPUBuffer>(buffer))).toEqual({ ok: false, error: { kind: 'changed' } });
  expect(fail).not.toHaveBeenCalled();
  expect(workerFaults).toHaveLength(before);
});

it('reports a failed lens shader when its request finishes', async () => {
  const device = { createBuffer() {}, createTexture() {}, createShaderModule() {}, createComputePipelineAsync: async () => denied() };
  const ready = vi.fn();
  const lens = new BentLayer(recording<GPUDevice>(device), ready);
  lens['pipe']('cluster');
  await vi.waitFor(() => expect(ready).toHaveBeenCalledOnce());
  reported('The sky through bent space cannot be drawn');
});
