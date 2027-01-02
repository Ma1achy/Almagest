import { afterEach, expect, it, vi } from 'vitest';
import { cameraEye, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { Opening, WebOpening } from '../../../../src/engine/render/frame/choice';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { failed, succeeded } from '../../../../src/core/result';
import { frameWorker } from './worker';
import type { GalaxyAsk } from '../../../../src/session/workers/catalogue-plan';

afterEach(() => vi.unstubAllGlobals());

it('draws seeded web light while the opening catalogue search remains in the crew', async () => {
  let release!: () => void;
  const held = new Promise<void>(done => { release = done; });
  let replyToQuery!: () => void;
  const waitForRecord = new Promise<void>(done => { replyToQuery = done; });
  const calls: string[] = [];
  const worker = await frameWorker({ at: null, seed: 21 }, async call => {
    calls.push(call.job);
    if (call.job === 'record' && (call.data as GalaxyAsk).address.cell[0] === 58) {
      await waitForRecord;
      return { id: call.id, made: failed({ kind: 'halo', message: 'The galaxy is absent' }) };
    }
    if (call.job === 'pick') {
      await held;
      return { id: call.id, made: succeeded({ level: 10, cell: [274, 268, 309], path: [0] }) };
    }
  });
  try {
    const { webOpened: { frames, centre } } = await worker.next((m): m is { webOpened: WebOpening } => 'webOpened' in m);
    const camera = defaultCamera(64, 48);
    camera.place = { at: { frame: frames.scene, ...centre }, flyPos: cameraEye(camera) };
    const request = { address: '', time: 0n, camera, frames, debug: DEBUG, seed: 21, viewChanged: true, wake: true,
      litStars: true, picture: true as const, pictureBands: visibleBands };
    let reply = await worker.ask(request);
    expect(reply.reading.late).toContain('opening galaxy');
    for (let attempt = 0; !reply.webLight?.count && attempt < 6; attempt++) reply = await worker.ask(request);
    expect(reply.webLight?.count).toBeGreaterThan(0);
    expect(reply.reading.eye.at.cell).toEqual(centre.cell);
    expect(reply.reading.eye.address).toBe('');
    expect(reply.reading.faults).toEqual([]);
    expect(calls.filter(job => job === 'pick')).toHaveLength(1);
    const { openCatalogue } = await import('../../../../src/universe/catalogue');
    const { catalogueTile } = await import('../../../../src/engine/simulate/web/work');
    const { halosInChecked } = await import('../../../../src/kinds/cosmos/primordial/web/map');
    const { TODAY } = await import('../../../../src/universe/time/now');
    const sky = openCatalogue({ seed: 21 });
    const stopped = /Ask the shared crew queue for catalogue work/;
    expect(() => sky.hosts(10, [274, 268, 309])).toThrow(stopped);
    expect(() => halosInChecked(sky, [0, 0, 0], 16, 0)).toThrow(stopped);
    expect(() => catalogueTile(sky, { level: 10, cell: [274, 268, 309] }, TODAY)).toThrow(stopped);
  } finally { release(); }
  const { opened } = await worker.next((m): m is { opened: Opening } => 'opened' in m);
  expect(opened.address).toBe('10/274/268/309/0');
  const { catalogueGalaxyLaws } = await import('../../../../src/makers/cosmos/galaxy/laws/catalogue');
  const { NONE } = await import('../../../../src/universe/common');
  const laws = await catalogueGalaxyLaws({ seed: 21, how: NONE }).of({ address: opened.address, moment: 0n });
  expect(laws.ok).toBe(true);
  const { catalogueAges } = await import('../../../../src/session/ages/catalogue');
  const age = await catalogueAges({ seed: 21, how: NONE }).of({ address: opened.address, moment: 0n });
  expect(age).toMatchObject({ ok: true, value: { galaxy: { record: { place: expect.anything() as unknown } } } });
  expect(calls).toContain('age');
  const request = { camera: defaultCamera(64, 48), frames: opened.frames, time: 0n, address: opened.address,
    debug: DEBUG, viewChanged: true };
  try {
    const current = await worker.ask({ ...request, inquire: { of: 'galaxy-address', address: '10/58/4/38/0' }, inquiryId: 1 });
    expect(current.told).toBeUndefined();
    const next = await worker.ask({ ...request, camera: { ...request.camera, azDeg: 30 } });
    expect(next.reading.eye.camera.azDeg).toBe(30);
  } finally { replyToQuery(); }
  const answer = await worker.next((message): message is { inquiryId: number; told: unknown } =>
    'inquiryId' in message && !('reading' in message));
  expect(answer).toMatchObject({ inquiryId: 1, told: { ok: false, error: { kind: 'halo' } } });
}, 180_000);
