import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../src/core/camera';
import { childFrame, universeFrame } from '../../../src/core/frames';
import { Flight, step, cameraAtStep, validate, type Fault } from '../../../tools/page/flight';
import { command } from '../../../tools/page/command.mjs';
import { difference } from '../../../src/app/measure/picture';
import { recorder } from '../../../tools/page/fault';
import { Things } from '../../../src/engine/things';
import { EventEmitter } from 'node:events';
import { commands } from '../../../tools/page/commands';

it('keeps exactly the last 120 nested eyes without losing clock ticks or accumulating motion', () => {
  const flight = new Flight(), scene = universeFrame(), frame = childFrame(scene, { id: 'ground', kind: 'body', unitPc: 1e-17, offset: [1e5, 0, 0] });
  const camera = defaultCamera(1512, 945);
  camera.place = { at: { frame, cell: [0, 0, 0], offset: [0, 0, 0] }, flyPos: [1e5, 0, 0] };
  const start = 2n ** 70n;
  for (let n = 0; n < 127; n++) {
    camera.place.at.offset[0] = n / 1000;
    flight.add(step(camera, start + BigInt(n), 2 * n));
  }
  const frames = JSON.parse(JSON.stringify(flight.read())) as ReturnType<Flight['read']>;
  expect(frames).toHaveLength(120);
  expect(frames[0]!.clock).toBe(String(start + 7n));
  expect(frames.at(-1)!.timeMs).toBe(252);
  const restored = cameraAtStep(frames[0]!, { scene, known: [frame] });
  expect(restored.place!.at.frame).toBe(frame);
  expect(restored.place!.at.offset[0]).toBe(.007);
  expect(() => cameraAtStep(frames[0]!, { scene, known: [] })).toThrow('ground');
  const fault = { format: 'almagest-fault-1', view: { hash: '#state=', moment: '0' }, frames,
    settings: {}, debug: {}, held: { chosen: null }, asked: {} } as Fault;
  validate(fault);
  expect(() => validate({ ...fault, debug: JSON.parse('{"__proto__":{}}') })).toThrow('recording');
  const damaged = structuredClone(fault);
  damaged.frames[0]!.place!.cell[0] = NaN;
  expect(() => validate(damaged)).toThrow('frame');
  frames[1]!.timeMs = -1;
  expect(() => validate(fault)).toThrow('frame');
});

it('detects a changed picture in the recorded comparison size', () => {
  const image = { width: 64, height: 36, data: new Uint8Array(64 * 36 * 4) }, other = structuredClone(image);
  other.data[0] = 127;
  expect(difference(image, image).worst).toBe(0);
  expect(difference(image, other).worst).toBe(127);
});

it('accepts an item address and refuses a bad seed or missing replay', () => {
  const addr = 'g|1|0,0,0|0|template|1';
  expect(command(['thing', 'template', '--seed', '42', '--at', addr]).request).toEqual({ action: 'thing', kind: 'template', seed: 42, at: addr });
  expect(() => command(['thing', 'tree', '--seed', '-1'])).toThrow();
  expect(() => command(['replay'])).toThrow('FILE');
  expect(command(['keep', 'moment.json']).output).toBe('moment.json');
});

it('saves the frame on the page and completes a pending save even when the page is hidden', async () => {
  const drawImage = vi.fn(), document = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: () => ({ getContext: () => ({ drawImage }), toDataURL: () => 'data:image/png;base64,YQ==' }),
  });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', document);
  const renderer = { things: new Things(), heldStars: () => [new ArrayBuffer(10)], ready: true, gpu: { faults: { log: [] } } };
  const session = { renderer, camera: defaultCamera(), clock: { now: 17n }, obs: { universeAt: 'here' }, showAgain: vi.fn() };
  const engine = { session, universe: 1, saved: () => ({ hash: '#state=', moment: '17' }) };
  const ui = { digicam: { settings: { frames: 60 } } };
  try {
    const flight = recorder(engine as unknown as Parameters<typeof recorder>[0], ui as unknown as Parameters<typeof recorder>[1], {} as HTMLCanvasElement, false);
    flight.frame(1, true);
    expect(drawImage).not.toHaveBeenCalled();
    const saving = flight.keep();
    flight.frame(2, true);
    const result = await saving;
    expect(result.held.starsBytes).toEqual([10]);
    expect(result.frames.map(f => f.picture)).toEqual([undefined, 1]);
    validate(JSON.parse(JSON.stringify(result)));
    const second = flight.keep();
    document.hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect((await second).address).toBe('here');
    expect(drawImage).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});

it('sends the command only to the focused page and accepts only that socket’s answer', () => {
  const ws = new EventEmitter(), use = vi.fn(), client = { socket: {}, send: vi.fn() };
  const plugin = commands();
  if (typeof plugin.configureServer !== 'function') throw Error('Missing Vite handler');
  Reflect.apply(plugin.configureServer, {}, [{ ws, middlewares: { use } }]);
  ws.emit('almagest:focus', {}, client);
  const request = Object.assign(new EventEmitter(), { method: 'POST', headers: { 'x-almagest': 'command' },
    socket: { remoteAddress: '::1' }, setEncoding() {} });
  const reply = Object.assign(new EventEmitter(), { end: vi.fn(), setHeader() {} });
  use.mock.calls[0]![1](request, reply);
  request.emit('data', '{"action":"keep"}');
  request.emit('end');
  expect(client.send).toHaveBeenCalledWith('almagest:command', { action: 'keep' });
  ws.emit('almagest:answer', {}, { socket: {} });
  expect(reply.end).not.toHaveBeenCalled();
  ws.emit('almagest:answer', { ok: true }, { ...client });
  expect(reply.end).toHaveBeenCalledWith('{"ok":true}');
});
