import { afterEach, expect, it, vi } from 'vitest';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { Opening } from '../../../../src/engine/render/frame/choice';
import type { GalaxyMatterAsk } from '../../../../src/engine/render/volume/scene/jobs';
import type { LuminousSpace } from '../../../../src/engine/render/volume/scene/radiance';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { lightStillComing } from '../../../../src/engine/render/frame/light-readiness';
import { FIRST_LAWS } from '../../../../src/universe/address/home';
import { commonIn } from '../../../../src/universe/common';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import type { Waiting } from '../../../../src/session/inquiry/aside';
import type { AgesAsk } from '../../../../src/session/workers/catalogue-plan';
import { frameWorker } from './worker';

afterEach(async () => {
  (await import('../../../../src/engine/run/jobs')).stopWork();
  vi.unstubAllGlobals();
});

type Worker = Awaited<ReturnType<typeof frameWorker>>;
type Picture = Awaited<ReturnType<Worker['ask']>>;
const ownLight = (reply: Picture, address: string) => (reply.spaces as LuminousSpace[]).find(space => space.light?.address === address)?.light;
// source: engine/render/volume/scene/jobs.ts, the matter is made in slices, and the pictures between them go on without it
async function pictureWithMatter(worker: Worker, request: Parameters<Worker['ask']>[0] & { readonly address: string }): Promise<Picture> {
  let reply = await worker.ask(request);
  for (let pictures = 0; pictures < 400 && !ownLight(reply, request.address)?.parts.length; pictures++) { await new Promise(done => { setTimeout(done, 25); }); reply = await worker.ask(request); }
  return reply;
}

it('opens a lit galaxy before its star population is made', async () => {
  const address = '10/273/448/247/0', finished = new Set<string>();
  const groups: number[] = [];
  let alone = 0;
  let release!: () => void;
  const coarse = new Promise<undefined>(done => { release = () => done(undefined); });
  const held = new Promise<never>(() => {});
  const worker = await frameWorker({ at: address, seed: 1 }, call => {
    if (call.job === 'age') alone++;
    if (call.job === 'ages') groups.push((call.data as AgesAsk).ticks.length);
    if (call.source === 'catalogue addresses' || call.job === 'spectrum') return;
    if (call.job === 'matter' && (call.data as GalaxyMatterAsk).side === 64) return coarse;
    return held;
  }, call => finished.add(call.source + '/' + call.job), 8);
  const { opened } = await worker.next((m): m is { opened: Opening } => 'opened' in m);
  await vi.dynamicImportSettled();
  const request = { address, time: 0n, camera: defaultCamera(96, 60), frames: opened.frames, debug: DEBUG, seed: 1,
    viewChanged: true, wake: true, litStars: true, picture: true, pictureBands: visibleBands };
  const waiting = await worker.ask({ ...request, inquire: { of: 'late' } });
  const told = waiting.told as Waiting;
  expect(told.late.map(row => row.what)).toContain('galaxy coarse matter');
  worker.postMessage({ question: { of: 'late' }, inquiryId: 7 });
  const aside = await worker.next((m): m is { inquiryId: number; told: unknown } => 'told' in m && !('reading' in m));
  expect(aside.inquiryId).toBe(7);
  expect((aside.told as Waiting).late, 'a held page is told what is late without a new frame').toEqual(told.late);
  const matter = told.jobs.find(row => row.job === 'matter');
  expect(matter?.askedBy).toContain('frame');
  expect(matter?.askedPx).toBeGreaterThan(0);
  expect(told.jobs.some(row => row.job === 'regions')).toBe(true);
  expect(finished.has('catalogue addresses/age')).toBe(true);
  expect(groups, `${alone} dates asked one by one`).toEqual([680]);
  expect(alone).toBeLessThan(5);
  release();
  const reply = await pictureWithMatter(worker, request);
  expect(reply.reading.faults).toEqual([]);
  const light = ownLight(reply, address);
  expect(light?.parts[0]?.side).toBe(64);
  expect(finished).not.toContain('galaxy/made');
  // source: engine/run/memory/offered.ts, the record of the first galaxy may come with the page and is then made by nobody
  finished.delete('catalogue addresses/record');
  // source: c407833e67, the spectrum of this galaxy comes with the page too, so no hand is asked for it, and the galaxy has its own light by it
  expect([...finished].sort()).toEqual(['catalogue addresses/age', 'catalogue addresses/ages', 'light-picture/matter']);
  expect(ownLight(reply, address)?.watts.every(watts => watts > 0)).toBe(true);
}, 120000);

it('lights the first galaxy of a visit while every hand still holds the web, its spectrum and first stars taken from what comes with the page', async () => {
  const address = '10/273/448/247/0', made = new Set<string>(), held = new Promise<never>(() => {});
  const worker = await frameWorker({ at: address, seed: 1, how: commonIn(FIRST_LAWS) }, call =>
    call.job === 'age' || call.job === 'ages' || call.job === 'matter' && (call.data as GalaxyMatterAsk).side === 64 ? undefined : held,
  call => made.add(call.source + '/' + call.job), 8);
  const { opened } = await worker.next((m): m is { opened: Opening } => 'opened' in m);
  await vi.dynamicImportSettled();
  const request = { address, time: 0n, camera: defaultCamera(96, 60), frames: opened.frames, debug: DEBUG, seed: 1,
    viewChanged: true, wake: true, litStars: true, picture: true, pictureBands: visibleBands };
  const reply = await pictureWithMatter(worker, request);
  expect(ownLight(reply, address)?.watts.every(watts => watts > 0)).toBe(true);
  const scene = new FlatScene();
  scene.spaces.push(...reply.spaces);
  expect(reply.webLight ?? undefined).toBe(undefined);
  expect(lightStillComing(scene, address)).toEqual([]);
  expect([...made].sort()).toEqual(['catalogue addresses/age', 'catalogue addresses/ages', 'light-picture/matter']);
}, 120000);
