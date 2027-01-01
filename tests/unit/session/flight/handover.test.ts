import { valueOf } from '../../names/value';
import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { BareSelection } from '../../../../src/session/selection';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { FlatHost } from '../../../../src/engine/render/debug-picture/pass.gpu';
import type { GpuContext } from '../../../../src/engine/render/gpu/context.gpu';
import { Hosts, type FlatFrame } from '../../../../src/engine/render/frame/hosts';
import { BareRenderer } from '../../../../src/engine/render/frame/render.gpu';
import { openWeb } from '../../engine/render/web/open';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { sessionFor } from '../../engine/render/frame/session';
import { simulated } from '../device';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function flight() {
  const sim = simulated();
  const host = valueOf(await FlatHost.create(sim.device, sim.canvas));
  const hosts = new Hosts<FlatFrame>();
  hosts.add(host);
  const gpu = { submitted: vi.fn(), lease: { device: sim.device } } as unknown as GpuContext;
  const flat = new BareRenderer(host, gpu, { worker: () => new Worker('test'), learn() {} }, hosts);
  const world = new BareSelection(undefined, undefined, undefined, openWeb());
  const visit = { address: 'a', camera: defaultCamera(1512, 945),
    clock: { now: 0n }, debug: { ...DEBUG }, flightFrames: () => flightFrames(1) };
  const render = () => flat.render(visit, false, performance.now());
  function reply(i: number) {
    const request = sim.sent[i]!;
    const { result, transfer } = world.answer(request);
    if (request.measure) result.memory = world.memory();
    sim.deliver(structuredClone(result, { transfer }));
  }
  render();
  reply(0);
  render();
  return { ...sim, visit, flat, render, reply };
}

it('measures only the pictures due on either side of a rest', async () => {
  const { flat, visit } = await flight(), { camera } = visit;
  const session = sessionFor(1, camera);
  session.hosts.flat = flat;
  vi.spyOn(session, 'wantsFrame').mockReturnValue(false);
  session.frame(camera.width, camera.height);
  let nowMs = Math.ceil(performance.now());
  const draw = () => { nowMs += 16; flat.draw(flat.scene, camera, visit.flightFrames(), true, nowMs); };
  for (let i = 0; i < 50; i++) draw();
  session.frame(camera.width, camera.height);
  nowMs += 10_000;
  for (let i = 0; i < 101; i++) draw();
  expect(flat.numbers).toMatchObject({ framesPerSecond: 62.5, p99Ms: 16, worstMs: 16 });
});

it('sends the moving eye without a scene or a generation number', async () => {
  const { visit, render, reply, sent, flat } = await flight();
  visit.address = 'b';
  visit.camera.azDeg += 90;
  render();
  expect(sent[1]?.address).toBe('b');
  for (const key of ['epoch', 'params', 'empty', 'catalogue']) expect(sent[1]).not.toHaveProperty(key);
  reply(1);
  expect(flat.answer?.reading.eye.address).toBe('b');
});

it('counts an answer as late until it comes, though no frame is drawn after it', async () => {
  const { visit, render, reply, flat } = await flight();
  const heldLate = flat.answer!.late;
  visit.camera.azDeg += 90;
  render();
  expect(flat.host.lightWaiting).toBe(true);
  expect(flat.numbers.late).toBe(heldLate + 2);
  reply(1);
  expect(flat.host.lightWaiting).toBe(true);
  expect(flat.numbers.late).toBe(flat.answer!.late + 1);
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

it.each(['lightGathers', 'lightTableComes'] as const)('asks a standing eye for the next answer only when the last one stands whole and on the chip, and a moved eye at once: %s', async held => {
  const { visit, render, reply, sent, flat, deliver } = await flight();
  for (let known = -1; known !== sent.length;) {
    known = sent.length;
    render();
    if (sent.length > known) reply(known);
  }
  const comes = vi.spyOn(flat.host, held, 'get').mockReturnValue(true);
  render();
  const asked = sent.length;
  deliver({ wake: true } as never);
  render();
  render();
  expect(sent).toHaveLength(asked);
  comes.mockReturnValue(false);
  render();
  expect(sent).toHaveLength(asked + 1);
  reply(asked);
  render();
  comes.mockReturnValue(true);
  deliver({ wake: true } as never);
  visit.camera.azDeg += 10;
  render();
  expect(sent).toHaveLength(asked + 2);
});
