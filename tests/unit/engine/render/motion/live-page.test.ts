import { describe, expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { steps } from '../../../../../src/universe/time/clock';
import type { Take } from '../../../../../src/universe/address/faces';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import type { GpuCameraChain, GpuRadianceTarget, GpuScreenTarget } from '../../../../../src/engine/render/picture/screen.gpu';
import { buildMotionScenario } from '../../../../../src/engine/render/motion/bench';
import type { MotionSpace } from '../../../../../src/engine/render/motion/contract';
import { applyLiveDaylight, extractFrameMotionScene } from '../../../../../src/engine/render/motion/live-scene';
import { wholePart } from '../../../helpers/whole-part';
import { MotionHost, openMotionHost } from '../../../../../src/engine/render/motion/pass.gpu';
import motionRenderPlug from '../../../../../src/engine/render/motion/plug';
import { valueOf } from '../../../names/value';

const channels = valueOf(channelsOf(visibleBands));

function makeDevice(withCompute: boolean) {
  const globalObj = globalThis as unknown as Record<string, unknown>;
  globalObj.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 };
  globalObj.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128 };

  const dispatches: string[] = [];
  let submits = 0;

  const base: Record<string, unknown> = {
    limits: { maxBufferSize: 128 << 20, maxStorageBufferBindingSize: 128 << 20, minUniformBufferOffsetAlignment: 256 },
    createShaderModule: () => ({ async getCompilationInfo() { return { messages: [] }; } }),
    createBuffer: (desc: { label?: string; size: number; usage: number }) => ({
      label: desc.label ?? '',
      size: desc.size,
      usage: desc.usage,
      destroy() {},
    }),
    createBindGroup: (desc: { layout: { label?: string }; entries: unknown[] }) => desc,
    createCommandEncoder: () => ({
      beginComputePass: () => {
        let pipe = '';
        return {
          setPipeline: (p: { label: string }) => { pipe = p.label; },
          setBindGroup: () => {},
          dispatchWorkgroups: () => { dispatches.push(pipe); },
          end: () => {},
        };
      },
      finish: () => ({ finished: true }),
    }),
    queue: {
      writeBuffer: () => {},
      submit: () => { submits++; },
    },
  };

  if (withCompute) {
    base.createBindGroupLayout = (desc: { label?: string }) => ({ label: desc.label ?? '' });
    base.createPipelineLayout = (desc: { label?: string }) => ({ label: desc.label ?? '' });
    base.createComputePipelineAsync = async (desc: { label?: string }) => ({ label: desc.label ?? '' });
  }

  return { device: base as unknown as GPUDevice, dispatches, submits: () => submits };
}

describe('MotionHost live-page wiring (plug -> host -> LightScene -> blur)', () => {
  it('opens cleanly on a headless twin device without compute pipelines and reports zero faults on bare view', async () => {
    const twin = makeDevice(false);
    const emptyTake = (async () => failed({ kind: 'part-not-in-yet', what: 'light' })) as unknown as Take;
    const host = await wholePart(await motionRenderPlug.picture!.open({ device: twin.device, active: true } as never, emptyTake));
    expect(host.name).toBe('body');
    const faults: string[] = [];
    const emptyScene = new FlatScene();
    expect(host.prepare({ scene: emptyScene, reading: { faults } } as never)).toBe(false);
    expect(faults).toEqual([]);
    host.destroy();
  });

  it('extracts live MotionSpace from FlatFrame, dispatches deform+raster on GPU, feeds LightScene, and chains blur.wgsl', async () => {
    const gpu = makeDevice(true);
    const built = buildMotionScenario('rock-fall', { seed: 42, moment: steps(5.2), width: 64, height: 40 });
    const flatScene = new FlatScene();
    const spaceIdx = flatScene.space(universeFrame('world-1'));
    (flatScene.spaces[spaceIdx] as MotionSpace).motion = built.scene;

    const frame = {
      scene: flatScene,
      camera: { width: 64, height: 40 },
      reading: { faults: [] as string[], eye: { address: '10/273/448/247/0', time: built.moment } },
    };
    expect(extractFrameMotionScene(frame as never)).toBe(built.scene);

    const host = await openMotionHost({ device: gpu.device, active: true } as never) as MotionHost;
    expect(host.prepare(frame as never)).toBe(true);
    expect(frame.reading.faults).toEqual([]);
    expect(host.dispatches).toBe(1);
    expect(gpu.submits()).toBe(1);
    expect(gpu.dispatches).toContain('Motion deform skinned');
    expect(gpu.dispatches).toContain('Motion raster hits');

    const lightScene = new LightScene(built.scene.camera.now.projection, visibleBands, channels);
    const given = host.giveLight(frame as never, lightScene, channels);
    expect(given.ok).toBe(true);
    expect(lightScene.surfaceHits).toBeDefined();
    expect(lightScene.surfaceHits!.width).toBe(64);
    expect(lightScene.surfaceHits!.height).toBe(40);
    expect(lightScene.points.length).toBeGreaterThan(0);

    let receivedBuffer: GPUBuffer | undefined;
    const baseChain: GpuCameraChain<GpuRadianceTarget, GpuRadianceTarget, GpuRadianceTarget> = {
      optics(target) {
        receivedBuffer = target.buffer;
        return succeeded(target);
      },
      sensor: succeeded,
      film: succeeded,
      look: target => succeeded({ width: target.width, height: target.height, buffer: target.buffer, meter: target.buffer } as GpuScreenTarget),
    };
    const chained = host.blurCameraChain(baseChain, true);
    const inBuf = gpu.device.createBuffer({ label: 'in-rad', size: 64 * 40 * 48, usage: 128 });
    const enc = gpu.device.createCommandEncoder();
    const res = chained.optics(
      { width: 64, height: 40, bands: visibleBands, channels, buffer: inBuf, bytes: 64 * 40 * 48, focalPx: 40 },
      { encoder: enc, exposure: { gain: 1 }, film: { grey: 0.18, contrast: 1, latitude: 4, toe: 0.02 }, mode: 'light', meter: inBuf },
    );
    expect(res.ok).toBe(true);
    expect(gpu.dispatches).toContain('Motion shutter blur');
    expect(receivedBuffer).toBe(host.motionPass!.blurredBuffer);
    host.destroy();
  });

  it('applies live daylight from the light face and reports missing daylight as a fault without fabricating numbers', async () => {
    const built = buildMotionScenario('herd', { seed: 42, moment: steps(5.2), width: 48, height: 32 });
    const air = new Float32Array(2 * 8 + 4);
    air.set([0.92, 0.88, 0.76, 0.31, 0.06, 0.11, 0.22, 0], 8);
    const lit = applyLiveDaylight(built.scene, {
      radiusM: 6_371_000,
      scaleM: 8_500,
      angles: 2,
      lamps: [{ disc: { id: 'sun', positionM: [0, 0, 1.496e11], radiusM: 6.96e8 }, fluxNmgy: [100, 100, 100], air }],
      occluders: [],
    }, channels);
    expect(lit.lighting.sunDir[2]).toBeCloseTo(1, 6);
    expect(lit.lighting.sunIrradianceWm2[0]).toBeGreaterThan(0);
    expect(lit.lighting.atmosphere?.verticalTransmission[0]).toBeCloseTo(0.92, 5);
    expect(lit.lighting.atmosphere?.planetRadiusM).toBeLessThanOrEqual(60_000);

    const missingTake = (async () => failed({ kind: 'part-not-in-yet', what: 'live sunlight' })) as unknown as Take;
    const twin = makeDevice(false);
    const host = await openMotionHost({ device: twin.device, active: true } as never, missingTake) as MotionHost;
    const flatScene = new FlatScene();
    const sIdx = flatScene.space(universeFrame('world-2'));
    (flatScene.spaces[sIdx] as MotionSpace).motion = built.scene;
    const frame = {
      scene: flatScene,
      camera: { width: 48, height: 32 },
      surface: { bands: visibleBands },
      reading: { faults: [] as string[], eye: { address: '10/273/448/247/0>11/0/0/0/39>A1', time: built.moment } },
    };
    host.prepare(frame as never);
    await new Promise(resolve => setImmediate(resolve));
    host.prepare(frame as never);
    expect(frame.reading.faults.some(msg => msg.includes('part-not-in-yet'))).toBe(true);
    host.destroy();
  });
});
