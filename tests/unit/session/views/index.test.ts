import { valueOf } from '../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatHost, FlatScene } from '../../../../src/engine/render/debug-picture/pass.gpu';
import { selectView } from '../../../../src/engine/render/views/view-choice.dev';
import { BareLook } from '../../../../src/session/views/index.dev';
import { freshViewing } from '../../../../src/session/views/words';
import type { BareSession } from '../../../../src/session/index';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { simulated } from '../device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function page() {
  const { device, canvas, encoder, buffers } = simulated(), begin = encoder.beginRenderPass, probe = new Float32Array(64 * 37).fill(-1);
  Object.assign(device, { createComputePipelineAsync: async () => ({ getBindGroupLayout: () => ({}) }) });
  Object.assign(encoder, { copyTextureToBuffer: vi.fn(), clearBuffer() {}, beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, end() {} }), beginRenderPass: () => Object.assign(begin(), { setScissorRect: vi.fn(), setViewport: vi.fn() }) });
  vi.stubGlobal('GPUTextureUsage', { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2, COPY_SRC: 4 });
  vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, UNIFORM: 8, MAP_READ: 16 });
  const make = buffers.getMockImplementation()!;
  buffers.mockImplementation(desc => { const made = make(desc); if (desc.label === 'Look readback') Object.assign(made, { getMappedRange: () => probe.buffer }); return made; });
  const host = valueOf(await FlatHost.create(device, canvas)), scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  scene.mark(scene.space(frames.scene), 1, 1, 0, 0xffffffff, 2);
  const reading = { chosen: { ground: 1 }, late: ['ground 0/1/0/0', 'ground 0/1/1/0', 'web'], faults: ['ground 3: no room to keep it'], over: 0, eye: { time: 0n },
    choices: [{ level: 'ground', address: 'g/s/b/0/7/3/3', errorPx: 2, radiusPx: 40, distanceM: 9 }], made: [{ level: 'ground', address: '', ends: [0, 0, 1, 0] }] };
  const flat = { host, numbers: { replies: 2, requests: 3 }, measureMemory: vi.fn(), memory: { ground: 5, rows: 9 },
    answer: { reading, asked: [{ source: 'ground', job: 'patch', state: 'running', why: 'screen', errorPx: 12, estimateMs: 2 }, { source: 'ground', job: 'patch', state: 'waiting', why: 'going', errorPx: 30, estimateMs: 2 }] } };
  const session = { debug: { ...DEBUG }, obs: { shaderDebugMode: 0 }, viewing: freshViewing(), clock: { now: 1n << 33n }, gpu: { lease: { device }, adapter: { info: { vendor: 'soft' } } }, flat, markDirty: vi.fn(), wantsFrame: () => true } as unknown as BareSession;
  return { session, look: new BareLook(session), draw: () => host.draw(scene, camera, frames), probe, flat, host };
}

it('hands out the numbers of a view and names what is under the pointer', async () => {
  const { session, look, draw, probe, host } = await page();
  selectView(session, 'lack');
  look.pointer = [10, 10];
  look.frame(1000);
  expect(session.debug.items).toBe(true);
  await vi.waitFor(() => { look.frame(2000); expect(host.look).toBeDefined(); });
  look.frame(3000);
  probe.set([2, 2, 4]);
  probe.set([2, 0, 3, 9], 64 * 36);
  expect(draw()).toBe(true);
  await vi.waitFor(() => { expect(look.readings()[0]!.under).toBeDefined(); });
  expect(look.readings()[0]).toMatchObject({ id: 'lack', unit: 'px', least: 2, most: 4, range: [1 / 16, 16],
    under: { what: 'mark', value: 2, metres: 9, level: 'ground', cellLevel: 7, address: 'g/s/b/0/7/3/3', errorPx: 2 } });
  selectView(session, 'bare');
  look.frame(4000);
  expect([host.look, session.debug.items, look.readings()[0]!.unit]).toEqual([undefined, undefined, undefined]);
});

it('puts two views beside each other', async () => {
  const { session, look, host } = await page();
  selectView(session, 'depth');
  session.viewing.beside = 'overdraw';
  look.frame(1000);
  expect(look.readings().map(r => r.id)).toEqual(['depth', 'overdraw']);
  await vi.waitFor(() => { look.frame(2000); expect(host.look).toBeDefined(); });
});

it('says what waits, who asked, what fails, what is held and how far the picture is behind', async () => {
  const { session, look, flat } = await page();
  const panel = (id: string, at: number) => { selectView(session, id); look.frame(at); return look.readings()[0]!.panel!; };
  expect(panel('waits', 1000).rows).toEqual([
    { label: 'lacks ground', value: 2, unit: 'things', note: 'ground 0/1/0/0, ground 0/1/1/0' }, { label: 'lacks web', value: 1, unit: 'things', note: 'web' },
    { label: 'maker ground: patch', value: 2, unit: 'jobs', note: '1 at work, up to 30 px off without it, for: screen, going' }]);
  expect(panel('failing', 2000).rows[0]!.label).toBe('ground 3: no room to keep it');
  expect(panel('memory', 5000).rows.map(r => r.label)).toEqual(['rows', 'ground']);
  expect(flat.measureMemory).toHaveBeenCalledOnce();
  expect(panel('clock', 6000).rows.at(-1)).toMatchObject({ label: 'The picture is behind by', value: 2 });
});
