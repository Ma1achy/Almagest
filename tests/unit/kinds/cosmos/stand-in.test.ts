import { globSync, readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { parsecM } from '../../../../src/core/physics/constants';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { cameraFocalPx, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import type { FlatFrame, Host } from '../../../../src/engine/render/frame/hosts';
import type { Lease } from '../../../../src/engine/render/gpu/lease.gpu';
import { channelsOf } from '../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../src/engine/render/picture/contract';
import type { SurfaceHitEncodeStep } from '../../../../src/engine/render/picture/screen.gpu';
import { gravityM, reachRg, useCore } from '../../../../src/kinds/cosmos/black-hole';
import { openHoles } from '../../../../src/kinds/cosmos/black-hole/picture/host.gpu';
import { openStars } from '../../../../src/kinds/cosmos/star/picture/host.gpu';
import { starRecordFromSphere } from '../../../../src/kinds/cosmos/star/picture/records';
import { designNamed } from '../../../../src/session/worlds/design';
import type { Take } from '../../../../src/universe/address/faces';
import { DAY, SUN_K, SUN_M } from '../../../../src/universe/systems/record';
import { SECOND, type Moment } from '../../../../src/universe/time/clock';
import { strictGpuDevice } from '../../engine/render/picture/strict-device';
import { valueOf } from '../../names/value';

afterEach(() => { vi.unstubAllGlobals(); });

const WIDE = 64, HIGH = 48, AXES = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const channels = valueOf(channelsOf(visibleBands)), camera = { ...defaultCamera(WIDE, HIGH), mode: 'fly' as const }, focalPx = cameraFocalPx(camera);
interface Look { readonly yaw: number; readonly nearer?: number; readonly moment?: Moment }

// source: debug-picture/view.ts, the axes of the eye lie right, down and behind in a row of 24
function framed(space: object, distanceM: number, { yaw, nearer = 1, moment = 0n }: Look): FlatFrame {
  const floats = new Float32Array(24), [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  floats.set([c, 0, -s], 8);
  floats.set([0, 1, 0], 12);
  floats.set([-s, 0, -c], 16);
  return { camera, scene: { spaces: [space] }, reading: { eye: { time: moment }, faults: [] }, surface: { wake() {} },
    points: { light: { bands: visibleBands, revision: 1 }, view: { rows: { stride: 24, floats }, eye: () => [0, 0, -distanceM * nearer] } } } as unknown as FlatFrame;
}

const sun = { id: 'sol', position: [0, 0, 0] as [number, number, number], radiusM: SUN_M, temperatureK: SUN_K, star: { seed: 3, day: 25.38 * DAY, gravity: 274, axes: AXES } };
const none: Take = () => Promise.resolve(failed({ kind: 'not-loaded', face: 'ages', why: 'no face in this test' } as never));
const unspotted = (name => name === 'stars' ? Promise.resolve(succeeded({ of: async () => succeeded({}) })) : none(name)) as Take;
const kinds: Readonly<Record<string, () => { open(lease: Lease): Promise<Host<FlatFrame>>; frame(look: Look): FlatFrame }>> = {
  hole() {
    const bytes = readFileSync(new URL('../../../../src/kinds/cosmos/black-hole/hole-disc.wasm', import.meta.url));
    useCore(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    const { disc, axes } = designNamed('hole-thin-5')!.scene.spheres[0]!.hole!, distanceM = reachRg(disc) * gravityM(disc.massSun) * focalPx / 12;
    return { open: lease => openHoles(lease, none), frame: look => framed({ holes: [{ address: 'body', positionM: [0, 0, 0], disc, axes, moment: look.moment ?? 0n }] }, distanceM, look) };
  },
  star() {
    return { open: lease => openStars(lease, unspotted), frame: look => framed({ frame: { unitPc: 1 / parsecM }, stars: [starRecordFromSphere(sun, 'body', 'g', look.moment ?? 0n)] }, SUN_M * focalPx / 10, look) };
  },
};

it('tries every body that draws over many frames', () => {
  const sources = new URL('../../../../src/kinds', import.meta.url).pathname;
  const slow = globSync(decodeURIComponent(sources) + '/**/*.gpu.ts').filter(file => /\bnew BandClock\(/.test(readFileSync(file, 'utf8')));
  expect(slow, 'a new one joins `kinds` above').toHaveLength(Object.keys(kinds).length);
});

for (const [name, kind] of Object.entries(kinds)) it(`keeps a ${name} in every frame, while the eye turns away and back, comes nearer, and the clock runs`, async () => {
  const sim = strictGpuDevice();
  const { open, frame } = kind(), host = await open({ device: sim.device } as Lease), target = sim.device.createBuffer({ label: 'hits', size: 80 * WIDE * HIGH, usage: GPUBufferUsage.STORAGE });
  const show = async (look: Look) => {
    const now = frame(look), scene = new LightScene({ width: WIDE, height: HIGH, focalPx }, visibleBands, channels);
    let laid = false;
    const ready = host.prepare(now), encoder = sim.device.createCommandEncoder();
    expect(host.giveLight!(now, scene, channels).ok).toBe(true);
    host.lightStands!();
    if (ready) expect(host.encodeSurfaceHits!(now, { encoder, target: { width: WIDE, height: HIGH, strideFloats: 20, buffer: target, markWritten() { laid = true; } } } as SurfaceHitEncodeStep, false).ok).toBe(true);
    sim.device.queue.submit([encoder.finish()]);
    await new Promise(done => setTimeout(done));
    expect(now.reading!.faults).toEqual([]);
    return laid && scene.hitEmitters.has(scene.emitterId('body'));
  };
  await vi.waitFor(async () => expect(await show({ yaw: 0 })).toBe(true), 60_000);
  const revisions = new Set<string>();
  // source: OURS, a busy processor gives each frame a smaller piece of the next picture, so how many frames it takes is not told, only that it comes while the eye goes on
  for (let i = 1; i <= 40 || revisions.size < 2 && i < 4000; i++) {
    const k = i % 40;
    expect(await show({ yaw: k * .004, nearer: 1 - k * .01 }), `turning, frame ${i}`).toBe(true);
    revisions.add(host.surfaceRevision!);
  }
  expect(revisions.size, 'is drawn anew underneath while the eye moves').toBeGreaterThan(1);
  for (let away = 0; away < 2; away++) await show({ yaw: Math.PI });
  expect(await show({ yaw: 0 }), 'the first frame back').toBe(true);
  for (let i = 1; i <= 20; i++) expect(await show({ yaw: 0, moment: BigInt(i) * 3600n * SECOND }), `a clock that runs, frame ${i}`).toBe(true);
  host.destroy();
}, 120_000);
