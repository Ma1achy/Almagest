import { dense } from './lens/dense';
import { prescriptionFromLensDesign } from '../../../../../src/engine/render/camera/lens/prescription';
import { describe, expect, it, vi } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { DEFAULT_VISIBLE_BANDS } from '../../../../../src/engine/render/camera/capture/input';
import { builtInInstrumentRecords } from '../../../../../src/engine/render/camera/capture/presets';
import { chainForPicture, lensPicturePart, telescopePicturePart, LensHost, TelescopeHost } from '../../../../../src/engine/render/camera/hosts.gpu';
import { createGpuCameraChain, lookPackSource, pictureBridgeSource } from '../../../../../src/engine/render/camera/picture-chain.gpu';
import { METER_WORDS } from '../../../../../src/engine/render/camera/meter/histogram';
import { packBridgeParams } from '../../../../../src/engine/render/camera/picture-layout';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { filmPicturePart, FilmHost } from '../../../../../src/engine/render/film/host.gpu';
import { openPictures } from '../../../../../src/engine/render/frame/guests';
import { Hosts, type FlatFrame } from '../../../../../src/engine/render/frame/hosts';
import { PictureHosts } from '../../../../../src/engine/render/frame/picture-hosts';
import { Lease, type GpuContext } from '../../../../../src/engine/render/gpu/context.gpu';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../session/device';
import { drawCameraWgslNative } from './native-pass';
import { runCameraWgslChain } from './wgsl-chain-run';

describe('frame camera hosts (lens, telescope, film) and portable WGSL GpuCameraChain', () => {
  it('runs picture-bridge.wgsl and look-pack.wgsl to unpack RadianceSample and pack neutral middle grey', () => {
    const width = 8;
    const height = 6;
    const stride = 16;
    const pixelCount = width * height;
    const samplesBuf = new ArrayBuffer(pixelCount * 48);
    const f32 = new Float32Array(samplesBuf);
    const u32 = new Uint32Array(samplesBuf);
    for (let i = 0; i < pixelCount; i++) {
      const base = i * 12;
      f32[base + 0] = 300;
      f32[base + 1] = 300;
      f32[base + 2] = 300;
      f32[base + 3] = 1e38;
      f32[base + 4] = 1;
      f32[base + 5] = 1;
      f32[base + 6] = 1;
      u32[base + 7] = 4;
      f32[base + 8] = 0;
      f32[base + 9] = 0;
      u32[base + 10] = 0;
      u32[base + 11] = 0;
    }

    const ideal = builtInInstrumentRecords().ideal!;
    const paramsBuf = packBridgeParams(ideal, { lensAndStars: false }, {
      width,
      height,
      stride,
      alreadySrgb: false,
      refGreyCdM2: 300,
    });
    const fParams = new Float32Array(paramsBuf, 16, 12);
    fParams.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

    const plane = new Float32Array(stride * height * 4);
    const aux = new Float32Array(stride * height * 4);
    const meter = new Uint32Array(METER_WORDS);
    const unpackExec = new WgslExec(new WgslParser().parse(pictureBridgeSource));

    unpackExec.dispatchWorkgroups('unpack_radiance', [1, 1, 1], {
      0: {
        0: { uniform: new Uint32Array(paramsBuf) },
        1: new Uint32Array(samplesBuf),
        2: plane,
        3: meter,
        4: aux,
      },
    });
    expect(meter[256]).toBe(pixelCount);
    expect(meter[257]).toBe(pixelCount * 4);
    expect(meter[258]).toBe(4);
    expect(plane[0]).toBeCloseTo(300, 2);

    const screenRaw = drawCameraWgslNative(
      lookPackSource,
      [paramsBuf, plane, new Uint32Array(1 + pixelCount)],
      [width, height],
      1,
    );
    const screen = new Uint32Array(screenRaw);
    expect(screen[0]).toBe(width);
    const center = screen[1 + 3 * width + 4]!;
    const r = center & 0xff;
    const g = (center >> 8) & 0xff;
    const b = (center >> 16) & 0xff;
    const a = (center >> 24) & 0xff;
    expect(a).toBe(255);
    expect(Math.abs(r - g)).toBeLessThanOrEqual(2);
    expect(Math.abs(g - b)).toBeLessThanOrEqual(2);
    expect(r).toBeGreaterThanOrEqual(112);
    expect(r).toBeLessThanOrEqual(124);
  });

  it('runs focus-motion.wgsl, glare.wgsl, sensor.wgsl and look-pack.wgsl directly via drawNative with Purkinje, starburst/ghosts and bokeh', () => {
    const records = builtInInstrumentRecords();
    const width = 48;
    const height = 36;
    const dayRad = new Float32Array(width * height * 3).fill(0.015);
    const nightRad = new Float32Array(width * height * 3).fill(2e-6);
    const depth = new Float32Array(width * height).fill(180);
    for (let y = 26; y < height; y++) for (let x = 0; x < width; x++) depth[y * width + x] = 1.25;

    const eyeDay = runCameraWgslChain({ width, height, radiance: dayRad, pixelScaleArcsec: 60 }, records.eye!, {}, 1);
    const eyeNight = runCameraWgslChain({ width, height, radiance: nightRad, pixelScaleArcsec: 60 }, records.eye!, {}, 1);
    const c = (18 * width + 24) * 3;
    expect(eyeNight.rgb[c + 2]!).toBeGreaterThan(eyeNight.rgb[c]!);
    expect(eyeNight.rgb[c + 1]!).toBeLessThan(eyeDay.rgb[c + 1]! * 0.8);

    const pxSr = (60 * Math.PI / 648000) ** 2;
    const sunPt = [{ xPx: 36, yPx: 8, fluxByBand: [1.5e7 * pxSr, 1.4e7 * pxSr, 1.3e7 * pxSr], depthM: Infinity }];
    const wideOpen = runCameraWgslChain(
      { width, height, radiance: dayRad, pixelScaleArcsec: 60, points: sunPt, seed: 5 },
      { ...records.camera50!, focus: { focusDistanceM: Infinity, fNumber: 1.8 }, exposure: { ...records.camera50!.exposure, program: 'Av', fNumber: 1.8 } },
      {},
      1,
    );
    const stoppedDown = runCameraWgslChain(
      { width, height, radiance: dayRad, pixelScaleArcsec: 60, points: sunPt, seed: 5 },
      { ...records.camera50!, focus: { focusDistanceM: Infinity, fNumber: 11 }, exposure: { ...records.camera50!.exposure, program: 'Av', fNumber: 11 } },
      {},
      1,
    );
    const spikeIdx = (14 * width + 36) * 3;
    expect(stoppedDown.rgb[spikeIdx]! + stoppedDown.rgb[spikeIdx + 1]!).toBeGreaterThan(wideOpen.rgb[spikeIdx]! + wideOpen.rgb[spikeIdx + 1]!);

    const lampPt = [{ xPx: 24, yPx: 14, fluxByBand: [120 * pxSr, 80 * pxSr, 40 * pxSr], depthM: 180 }];
    const sharpInf = runCameraWgslChain(
      { width, height, radiance: nightRad, depthM: depth, pixelScaleArcsec: 120, points: lampPt, seed: 5 },
      { ...records.camera50!, focus: { focusDistanceM: Infinity, fNumber: 1.8 }, exposure: { ...records.camera50!.exposure, program: 'M', exposureS: 0.25, fNumber: 1.8, iso: 400 } },
      {},
      1,
    );
    const bokehNear = runCameraWgslChain(
      { width, height, radiance: nightRad, depthM: depth, pixelScaleArcsec: 120, points: lampPt, seed: 5 },
      { ...records.camera50!, focus: { focusDistanceM: 1.25, fNumber: 1.8 }, exposure: { ...records.camera50!.exposure, program: 'M', exposureS: 0.25, fNumber: 1.8, iso: 400 } },
      {},
      1,
    );
    const lens = prescriptionFromLensDesign(records.camera50!.lens);
    const sample = (focusM: number) => dense(lens, width, height, 120, 1.8, focusM, lampPt[0]!).get(14)!.get(28)!.red;
    const linear = (photo: typeof sharpInf) => photo.focusPlane[(14 * photo.stride + 28) * 4]!;
    const exact = sample(1.25) / sample(Infinity);
    const ratio = linear(bokehNear) / linear(sharpInf);
    if (process.env.LENS_CHECK) console.log({ exact, ratio });
    expect(exact).toBeLessThan(1);
    expect(ratio).toBeCloseTo(exact, 1);
    const ringIdx = (14 * width + 28) * 3;
    expect([sharpInf.rgb[ringIdx], bokehNear.rgb[ringIdx]]).toEqual([255, 255]);
  });

  it('registers lens, telescope and film hosts in frame order and drives all GpuCameraChain stages', async () => {
    const sim = simulated();
    const computePass = { setPipeline: vi.fn(), setBindGroup: vi.fn(), dispatchWorkgroups: vi.fn(), dispatchWorkgroupsIndirect: vi.fn(), end: vi.fn() };
    Object.assign(sim.encoder, { beginComputePass: vi.fn(() => computePass), clearBuffer: vi.fn(), copyBufferToBuffer: vi.fn() });
    Object.assign(sim.device, {
      createBindGroupLayout: vi.fn(() => ({})),
      createPipelineLayout: vi.fn(() => ({})),
      createComputePipeline: vi.fn(() => ({ getBindGroupLayout: () => ({}) })),
      createRenderPipeline: vi.fn(() => ({ getBindGroupLayout: () => ({}) })),
    });
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4, QUERY_RESOLVE: 8, MAP_READ: 16, UNIFORM: 32, INDIRECT: 64 });
    vi.stubGlobal('GPUShaderStage', { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 });
    const lease = new Lease(sim.device, 0, vi.fn());
    const hosts = new Hosts<FlatFrame>();
    const opened = await openPictures(hosts, lease, async () => [
      filmPicturePart('portra'),
      lensPicturePart(builtInInstrumentRecords().camera50),
      telescopePicturePart(builtInInstrumentRecords().hubble),
    ]);
    expect(opened.ok).toBe(true);
    expect(hosts.readings.map(r => r.name)).toEqual(['lens', 'telescope', 'film']);

    const frame: FlatFrame = {
      camera: defaultCamera(64, 48),
      frames: flightFrames(1),
      scene: new FlatScene(),
      force: true,
    };
    hosts.prepare(frame);
    expect(hosts.ready).toBe(true);
    expect(hosts.draw(frame)).toBe(true);

    const lensHost = new LensHost(sim.device, builtInInstrumentRecords().camera50);
    const teleHost = new TelescopeHost(sim.device, builtInInstrumentRecords().hubble);
    const filmHost = new FilmHost(sim.device, 'portra');
    expect(lensHost.prepare(frame)).toBe(true);
    expect(teleHost.prepare(frame)).toBe(true);
    expect(teleHost.lastPixelScaleArcsec).toBeGreaterThan(0);
    expect(filmHost.prepare(frame)).toBe(true);
    expect(filmHost.stockId).toBe('portra');

    const camWithFocus = {
      ...builtInInstrumentRecords().camera50!,
      focus: { focusDistanceM: 2.0, fNumber: 2.8 },
    };
    const chain = createGpuCameraChain(sim.device, camWithFocus);
    const dummyBuf = sim.device.createBuffer({ size: 64 * 48 * 48, usage: GPUBufferUsage.STORAGE });
    const step = { encoder: sim.device.createCommandEncoder(), moment: 100n };
    const opt = chain.optics({
      width: 64,
      height: 48,
      bands: DEFAULT_VISIBLE_BANDS,
      channels: 3,
      buffer: dummyBuf,
      bytes: dummyBuf.size,
      sources: [{ xPx: 32, yPx: 24, depthM: 100, fluxRgb: [500, 400, 300] }],
    }, step);
    expect(opt.ok).toBe(true);
    if (opt.ok) {
      const sig = chain.sensor(opt.value, step);
      expect(sig.ok).toBe(true);
      if (sig.ok) {
        const dev = chain.film(sig.value, step);
        expect(dev.ok).toBe(true);
        if (dev.ok) {
          const out = chain.look(dev.value, step);
          expect(out.ok).toBe(true);
          if (out.ok) {
            expect(out.value.width).toBe(64);
            expect(out.value.height).toBe(48);
          }
        }
      }
    }
    expect(computePass.dispatchWorkgroups).toHaveBeenCalledTimes(6);
    expect(sim.device.createComputePipeline).toHaveBeenCalledWith(expect.objectContaining({
      compute: expect.objectContaining({ entryPoint: 'bokeh' }),
    }));

    computePass.dispatchWorkgroups.mockClear();
    const idealChain = createGpuCameraChain(sim.device, builtInInstrumentRecords().ideal!);
    const idealOpt = idealChain.optics({
      width: 64,
      height: 48,
      bands: DEFAULT_VISIBLE_BANDS,
      channels: 3,
      buffer: dummyBuf,
      bytes: dummyBuf.size,
      sources: [],
    }, step);
    expect(idealOpt.ok).toBe(true);
    expect(computePass.dispatchWorkgroups).toHaveBeenCalledTimes(1);
    idealChain.destroy();

    computePass.dispatchWorkgroups.mockClear();
    const eyeChain = createGpuCameraChain(sim.device, builtInInstrumentRecords().eye!);
    const page = chainForPicture(eyeChain, () => ({ moment: 1_000_000n, pixelScaleArcsec: 200, adaptingCdM2: 5, meanRgb: [1, 1, 1], lamps: [{ xPx: 32, yPx: -9, depthM: Infinity, wattsPerM2: [1, 1, 1] }] }));
    const pictured = { width: 64, height: 48, bands: { channels: [[[0.61, 1]], [[0.55, 1]], [[0.465, 1]]] as [number, number][][], z: 0 }, channels: 3 as never, buffer: dummyBuf, bytes: dummyBuf.size, focalPx: 100, solid: false };
    const eyeStep = { encoder: step.encoder } as never;
    expect(page.optics(pictured, eyeStep).ok).toBe(true);
    const first = computePass.dispatchWorkgroups.mock.calls.length;
    for (let frame = 0; eyeChain.eyeWaiting > 0 && frame < 30; frame++) expect(page.optics(pictured, eyeStep).ok).toBe(true);
    const settled = computePass.dispatchWorkgroups.mock.calls.length;
    expect(page.optics(pictured, eyeStep).ok).toBe(true);
    expect(computePass.dispatchWorkgroups.mock.calls.length - settled).toBeLessThan(first / 3);
    expect(eyeChain.eyeNow?.pupilMm).toBeGreaterThan(2);
    expect(eyeChain.encodeEyeOpening(step.encoder, [64, 32], dummyBuf)).toMatchObject({ ok: true });
    eyeChain.destroy();

    const gpu = { lease, submitted: vi.fn() } as unknown as GpuContext;
    const pictureHosts = new PictureHosts({
      pictures: async () => [lensPicturePart(), telescopePicturePart(), filmPicturePart('portra')],
      cameraChain: chain,
      font: {},
      worker: () => new Worker('test'),
      learn: vi.fn(),
    });
    const res = await pictureHosts.open(lease, gpu, sim.canvas);
    expect(res.ok).toBe(true);
    pictureHosts.setCameraChain(filmHost.cameraChain);
    pictureHosts.destroy();
    chain.destroy();
    lensHost.destroy();
    teleHost.destroy();
    filmHost.destroy();
    hosts.destroy();
  });
});
