import { afterEach, expect, it, vi } from 'vitest';
import { childFrame, positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../src/core/result';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import type { BareRequest } from '../../../../../../src/engine/render/frame/choice';
import type { Eye } from '../../../../../../src/engine/render/level/world';
import { cameraQuaternionFromRows, facingRows } from '../../../../../../src/engine/render/camera/flight/orientation';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import { shareToName } from '../../../../../../src/engine/render/volume/scene/bright';
import { interstellar } from '../../../../../../src/engine/render/volume/scene/interstellar';
import { interstellarJobs, type NebulaeAsk } from '../../../../../../src/engine/render/volume/scene/jobs';
import type { MatterQueue } from '../../../../../../src/engine/render/volume/scene/matters';
import type { Answer } from '../../../../../../src/universe/address/faces';
import { NONE } from '../../../../../../src/universe/common';
import { simulateDeadlines } from '../../../run/jobs/turn';
import { designNamed } from '../../../../../../src/session/worlds/design/index';
import { valueOf } from '../../../../names/value';

const address = '10/273/448/247/0', focalPx = 1000, radiusM = 5e20;
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function galaxyInView() {
  const asked: { share: number; errorPx: number; give(found: readonly string[]): void; fail(): void; signal?: AbortSignal }[] = [], wake = vi.fn();
  const queue: MatterQueue = {
    peek: () => undefined,
    request: (_source, job, data, _reason, signal, errorPx) => new Promise((done, fail) => {
      if (job === 'regions') asked.push({ share: (data as NebulaeAsk).leastShare, errorPx: errorPx!(), signal, give: found => done({ result: succeeded(found) } as never), fail: () => fail(Error('gone')) });
    }),
  };
  const world = interstellar({ seed: 1, how: NONE, wake, cause: () => 0, take: (async (name: string) => name === 'nebulae' ? succeeded({}) : failed({ kind: 'part-not-in-yet', what: 'light' })) as never }, queue);
  const camera = defaultCamera(800, 600), frame = childFrame(universeFrame(), { id: 'galaxy', kind: 'galaxy', unitPc: 10 }), frames = { scene: frame, known: [frame] };
  const look = async (radiusPx: number, day?: ReturnType<typeof onMars>) => {
    const request = { time: 0n, pictureBands: visibleBands, frames: day?.frames ?? frames, debug: { system: 'light-picture/plain' } } as unknown as BareRequest;
    world.begin!(request);
    const eye = { address: '', at: positionAt(frame, [0, 0, 0]), frames, camera, time: 0n, focalPx, sceneOffset: [0, 0, 0] } satisfies Eye;
    const level = world.levels({ request, camera: day?.camera ?? camera, bodies: day?.scene ?? null }).interstellar!;
    void [...level.here({ address, camera, radiusM, distanceM: radiusM * focalPx / radiusPx, galaxy: { address, frame, radiusM } } as never, eye)];
    await rest();
  };
  const held = () => valueOf((world.held as { pending: Map<string, { regions: Answer<readonly string[]> }> }).pending.get(address)!.regions);
  const holds = () => (world.held as { pending: Map<string, object> }).pending.has(address);
  return { asked, world, look, held, holds, wake };
}
const rest = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

it('asks a small galaxy for its brightest nebulae alone, finer ones as it grows, and no list at all of its own where they have a form and come whole', async () => {
  const { asked, world, look, held } = galaxyInView();
  await look(9);
  expect(asked).toHaveLength(1);
  expect(asked[0]!.share).toBeCloseTo(.01 / (Math.PI * 16 ** 2), 12);
  expect(asked[0]!.errorPx).toBeCloseTo(.09);
  asked[0]!.give(['bright']);
  await rest();
  await look(15);
  expect(asked).toHaveLength(1);
  expect(held()).toEqual(['bright']);

  await look(20);
  expect(asked[1]!.share).toBeCloseTo(asked[0]!.share / 4, 12);
  expect(held()).toEqual(['bright']);
  expect(world.late).toContain('galaxy regions ' + address);

  await look(40);
  expect(asked[1]!.signal!.aborted).toBe(true);
  expect(asked[2]!.share).toBeLessThan(asked[1]!.share / 9);
  asked[1]!.give(['too late']);
  asked[2]!.give(['bright', 'faint']);
  await rest();
  expect(held()).toEqual(['bright', 'faint']);

  await look(300);
  expect(held()).toEqual(['bright', 'faint']);
  await look(60);
  expect(asked).toHaveLength(3);
  await look(15);
  expect(asked[3]!.share).toBe(asked[0]!.share);
});

it('asks again for a list that failed, keeps the older one until it is there, and tells of it when it goes on failing', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  simulateDeadlines();
  const { asked, world, look, held, wake } = galaxyInView();
  await look(9);
  asked[0]!.give(['bright']);
  await rest();
  await look(40);
  for (let tries = 1; tries <= 3; tries++) {
    asked[tries]!.fail();
    await rest();
    expect(held()).toEqual(['bright']);
    await look(40);
    expect(asked).toHaveLength(1 + tries);
    wake.mockClear();
    await vi.advanceTimersByTimeAsync(1000 * 2 ** tries);
    expect(wake).toHaveBeenCalled();
    if (tries === 3) expect(world.faults!.join()).toContain(address);
    await look(40);
    expect(asked[1 + tries]!.share).toBe(asked[1]!.share);
  }
  asked[4]!.give(['bright', 'faint']);
  await rest();
  await look(40);
  expect(held()).toEqual(['bright', 'faint']);
  expect(world.faults!.join()).not.toContain(address);
  expect(asked).toHaveLength(5);
});

it('leaves a galaxy its nebulae while it stays between half and twice the size they are for', () => {
  const at = shareToName(20)!;
  for (const radiusPx of [17, 31, 9]) expect(shareToName(radiusPx, at)).toBe(at);
  expect(shareToName(33, at)!).toBeLessThan(at);
  expect(shareToName(7, at)!).toBeGreaterThan(at);
  expect(shareToName(100)).toBeUndefined();
  expect(shareToName(150, at)).toBe(at);
});

it('gives no list twice the same name', () => {
  const ask: NebulaeAsk = { seed: 1, how: NONE, address, ticks: '0', revision: 0, leastShare: 0 }, { key } = interstellarJobs.jobs.regions;
  expect(key(ask)).not.toBe(key({ ...ask, leastShare: shareToName(9)! }));
});

function onMars() {
  const { scene } = designNamed('mars-ground')!, { look, frame } = scene, camera = defaultCamera(480, 270);
  Object.assign(camera, { mode: 'fly', flyPos: [...look!.eye], place: { at: positionAt(frame, look!.eye), flyPos: [...look!.eye] }, flyQuat: cameraQuaternionFromRows(facingRows(look!.fwd, look!.up).flat()) });
  return { scene, camera, frames: { scene: frame, known: [frame] } };
}

it('asks a galaxy around the eye for no list of its own', async () => {
  const { asked, look } = galaxyInView();
  for (let i = 0; i < 3; i++) await look(5000);
  expect(asked).toEqual([]);
});

it('stops and lets go of the nebulae of a galaxy that the day sky outshines, and asks again in the dark', async () => {
  const { asked, look, holds } = galaxyInView(), day = onMars();
  await look(20);
  expect(holds()).toBe(true);
  await look(20, day);
  expect(holds()).toBe(false);
  expect(asked[0]!.signal!.aborted).toBe(true);
  await look(20, day);
  expect(asked).toHaveLength(1);
  await look(20);
  expect(asked).toHaveLength(2);
});
