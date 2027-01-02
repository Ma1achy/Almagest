import { afterEach, expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { MOST_ROOM_FRAMES, ROWS_A_FRAME_BYTES } from '../../../../../src/engine/render/debug-picture/rows/places';
import { SentBytes } from '../../../../../src/engine/render/memory/sent.gpu';
import { StoredTable } from '../../../../../src/engine/render/picture/stored-table';
import type { VolumeNews } from '../../../../../src/engine/render/picture/volume-shelf';
import type { VolumeBlock } from '../../../../../src/engine/render/picture/volume-store';
import type { BareAnswer } from '../../../../../src/engine/render/frame/choice';
import { Hosts, type FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { BareRenderer } from '../../../../../src/engine/render/frame/render.gpu';
import type { GpuContext } from '../../../../../src/engine/render/gpu/context.gpu';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import { BareSelection } from '../../../../../src/session/selection';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { mockGpuDevice } from '../../../helpers/gpu';
import { simulated } from '../../../session/device';
import { openWeb } from '../web/open';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function opened({ device, canvas }: Pick<ReturnType<typeof mockGpuDevice>, 'device' | 'canvas'>) {
  const host = valueOf(await FlatHost.create(device, canvas)), hosts = new Hosts<FlatFrame>();
  hosts.add(host);
  return new BareRenderer(host, { submitted: vi.fn(), lease: { device } } as unknown as GpuContext, { worker: () => new Worker('test'), learn() {} }, hosts);
}

const PATCHES = 0, CORNER_WORDS = 8;
async function flight() {
  const sim = simulated(), flat = await opened(sim), world = new BareSelection(undefined, undefined, undefined, openWeb());
  const visit = { address: 'a', camera: defaultCamera(1512, 945), clock: { now: 0n }, debug: { ...DEBUG }, flightFrames: () => flightFrames(1) };
  let answered = 0;
  // the real answer to the request, with so many bytes of rows more
  const reply = (bytes: number, change?: (answer: BareAnswer) => void) => {
    const { result } = world.answer(sim.sent[answered++]!), words = bytes / 4, edits = [...result.edits];
    if (words) edits[PATCHES] = { count: words / CORNER_WORDS, spans: Uint32Array.of(0, words), data: new Uint32Array(words).fill(answered) };
    const answer: BareAnswer = { ...structuredClone({ ...result, edits: [] }), edits };
    change?.(answer);
    sim.deliver(answer as never);
    return answer;
  };
  const render = () => { flat.render(visit, false, performance.now()); };
  render();
  reply(0);
  render();
  return { ...sim, flat, visit, render, reply, waits: () => sim.sent.length > answered };
}

it.each([[9, 3], [30, 10]])('falls no further behind on a fast flight on which every answer brings %i MB than its own rows take', async (mb, parts) => {
  const { flat, visit, render, reply, sent, waits } = await flight();
  const askedAt = new Map<unknown, number>();
  let worst = 0, shown = 0, behind = 0, now: unknown = flat.answer;
  for (let frame = 0; frame < 200; frame++) {
    visit.camera.azDeg += 3;
    if (waits()) { const at = frame - 1, answer = reply(mb * 2 ** 20); askedAt.set(answer.reading, at); }
    render();
    if (flat.answer !== now) { now = flat.answer; shown++; behind = frame - askedAt.get(flat.answer!.reading)!; worst = Math.max(worst, behind); }
  }
  console.log(mb, 'MB an answer: shown', shown, 'asked', sent.length, 'frames from question to picture, at most', worst);
  expect(shown).toBeGreaterThan(200 / (parts + 3));
  expect(sent.length - shown).toBeLessThanOrEqual(3);
  expect(worst).toBeGreaterThanOrEqual(parts);
  expect(worst).toBeLessThanOrEqual(parts + 2);
});

it('lets a body go on along its way, and an answer to a question through, while rows are brought', async () => {
  const { flat, visit, render, reply, sent } = await flight(), stands = flat.answer, before = flat.scene.spaces[0]!;
  expect(before).toBeDefined();
  visit.camera.azDeg += 3;
  const told = flat.inquire({ of: 'survey' });
  render();
  let moved: unknown;
  reply(3 * ROWS_A_FRAME_BYTES, answer => { moved = answer.spaces[0] = { ...answer.spaces[0]!, frame: { ...before.frame } }; answer.inquiryId = sent.at(-1)!.inquiryId; answer.told = 'told'; });
  expect(flat.answer).toBe(stands);
  expect(flat.scene.spaces[0]!.frame).toBe((moved as typeof before).frame);
  await expect(told).resolves.toMatchObject({ ok: true });
  render();
  expect(flat.answer).toBe(stands);
  render();
  render();
  expect(flat.answer).not.toBe(stands);
});

it('shows the whole picture again on a new device when the old one is lost while rows wait', async () => {
  const { flat, visit, render, reply, sent } = await flight(), stands = flat.answer;
  visit.camera.azDeg += 3;
  render();
  reply(3 * ROWS_A_FRAME_BYTES);
  render();
  expect(flat.answer).toBe(stands);
  const link = flat.detach()!, next = mockGpuDevice(), asked = sent.length;
  flat.destroy();
  const after = await opened(next);
  after.resume(link);
  const draw = () => { after.render(visit, false, performance.now()); };
  draw();
  expect(sent).toHaveLength(asked + 1);
  const whole = reply(3 * ROWS_A_FRAME_BYTES);
  for (let n = 0; n < 4; n++) draw();
  expect(after.answer?.reading).toBe(whole.reading);
  for (const [table, rows] of after.scene.groups.entries()) expect(rows.count).toBe(whole.edits[table]?.count ?? 0);
  expect(after.scene.patches.words.subarray(0, whole.edits[PATCHES]!.data.length)).toEqual(whole.edits[PATCHES]!.data);
  expect(after.scene.patches.ahead).toBeUndefined();
});

it('asks for what the frames since the last question left free, after a picture that stood for two seconds no more than the cap, and never sends more in a frame than the bound', async () => {
  const { flat, visit, render, reply, sent, device } = await flight(), chip = SentBytes.on(device.queue);
  const turn = () => { visit.camera.azDeg += 3; render(); };
  turn();
  const asked = sent.length;
  for (let frame = 0; frame < 120; frame++) render();
  expect(sent.length, 'the worker is still at the last question').toBe(asked);
  reply(0);
  turn();
  const room = sent.at(-1)!.freeRowsBytes!;
  expect(room).toBe(MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES);
  const answer = reply(room);
  let frames = 0, most = 0, before = chip.total;
  const other = device.createBuffer({ size: 4096, usage: GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(other, 0, new Uint8Array(other.size));
  for (; flat.answer?.reading !== answer.reading && frames < 60; frames++) { render(); most = Math.max(most, chip.total - before); before = chip.total; }
  other.destroy();
  console.log('room MB', room / 2 ** 20, 'frames until it stands', frames, 'most MB sent in a frame', most / 2 ** 20);
  expect(frames).toBeLessThanOrEqual(MOST_ROOM_FRAMES + 2);
  expect(most).toBeLessThanOrEqual(ROWS_A_FRAME_BYTES);
  turn();
  expect(sent.at(-1)!.freeRowsBytes!, 'frames that were full leave nothing').toBeLessThan(MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES);
});

it('asks once more for a table whose answer is lost, tells its name meanwhile, and goes on when it comes', async () => {
  let nowMs = 1e6;
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
  const { flat, visit, render, reply, sent } = await flight(), { volumes } = flat.scene;
  const sky: VolumeBlock = { key: 'sky', revision: 1, data: new Float32Array(4), once: true };
  volumes.apply({ names: ['sky'], blocks: [sky] });
  const table = volumes.get('sky') as StoredTable;
  table.letGo();
  table.ask();
  const wanted = () => sent.map(({ volumesWanted }) => volumesWanted).filter(Boolean);
  render();
  expect(wanted()).toEqual([['sky']]);
  const asked = sent.length;
  for (let i = 0; i < 100; i++) { nowMs += 16; render(); }
  expect(sent.length, 'questions while the first answer may still come').toBe(asked);
  expect(volumes.late(nowMs)).toEqual([]);
  for (let i = 0; i < 250; i++) { nowMs += 16; render(); }
  expect(wanted()).toEqual([['sky'], ['sky']]);
  expect(volumes.late(nowMs)).toEqual([{ part: 'tables', says: 'sky was asked for 6 s ago and has not come' }]);
  reply(0, answer => { (answer as { volumes: VolumeNews }).volumes = { names: ['sky'], blocks: [sky] }; });
  nowMs += 16;
  render();
  render();
  expect((volumes.get('sky') as StoredTable).isHeld).toBe(true);
  expect(volumes.late(nowMs)).toEqual([]);
  expect(volumes.wanted).toEqual([]);
  expect(visit.address).toBe('a');
});
