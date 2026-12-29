import { afterEach, expect, it, vi } from 'vitest';
import type { Bands } from '../../../../../../src/core/physics/light/emission/bands';
import { substance } from '../../../../../../src/core/physics/matter/substances';
import { materialRow, NONE } from '../../../../../../src/core/physics/matter/types';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../../src/engine/render/debug-picture/pass.gpu';
import { PictureMatter } from '../../../../../../src/engine/render/matter/surface/binding.gpu';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { flightFrames } from '../../../../../../src/universe/time/scene-frames';
import { simulated } from '../../../../session/device';

afterEach(() => { vi.unstubAllGlobals(); });

const rock = materialRow({ sub: [substance('basalt'), NONE, NONE, NONE] });
const ice = materialRow({ sub: [substance('old ice'), NONE, NONE, NONE] });
const visible = (): Bands => ({ channels: [[[.65, 1]], [[.55, 1]], [[.45, 1]]], z: 0 });

async function ready() {
  const sim = simulated();
  vi.mocked(sim.device.createBindGroup).mockReturnValue({} as GPUBindGroup);
  const opened = await FlatHost.create(sim.device, sim.canvas);
  if (!opened.ok) return expect.fail(opened.error.message);
  const host = opened.value;
  host.matter = new PictureMatter(sim.device);
  const scene = new FlatScene(), frames = flightFrames(1);
  scene.space(frames.scene);
  const pipeline = { getBindGroupLayout: vi.fn(() => ({})) } as unknown as GPURenderPipeline;
  const draw = () => host.draw(scene, defaultCamera(320, 240), frames, true);
  return { ...sim, host, draw, scene, pipeline };
}

it('binds all prepared materials in one table across picture passes and replay', async () => {
  const { host, scene, pipeline, draw, device, write, buffers, encoder } = await ready();
  const table = new MatterTable(), bands = visible();
  for (const [name, row] of [['surface', rock], ['volume', ice]] as const) {
    const index = table.add(row);
    host.picture.add({ name, needs: ['material', 'bindMatter'], bytes: 0, chipMs: null, destroy: vi.fn(),
      prepare(frame) {
        expect(frame.material!(row)).toBe(index);
        return true;
      },
      draw(frame) {
        expect(frame.bindMatter!(pipeline, 1, bands)).toEqual({ ok: true, value: undefined });
        return true;
      },
    });
  }
  draw();
  const buffer = buffers.mock.results.find(entry => entry.value.label === 'Picture matter')!.value;
  expect(host.stats).toMatchObject({ picturePasses: 2, matterBytes: buffer.size, matterWrittenBytes: buffer.size });
  const uploads = () => write.mock.calls.filter(call => call[0] === buffer);
  expect(uploads()).toEqual([[buffer, 0, table.words(bands)]]);
  expect(device.createBindGroup).toHaveBeenCalledWith(expect.objectContaining({ entries: [{ binding: 0, resource: { buffer } }] }));
  expect(encoder.beginRenderPass.mock.results[0]!.value.setBindGroup).toHaveBeenCalledTimes(2);
  host.replay(scene, {} as GPUTextureView, {} as GPUTextureView);
  host.replay(scene, {} as GPUTextureView, {} as GPUTextureView, 1);
  expect(host.stats.picturePasses).toBe(2);
  draw();
  expect(host.stats.matterWrittenBytes).toBe(0);
  expect(uploads()).toHaveLength(1);
  bands.z = 1;
  draw();
  expect(host.stats.matterWrittenBytes).toBe(buffer.size);
  expect(uploads()).toHaveLength(2);
  expect(uploads()[1]![2]).toEqual(table.words(bands));
  host.destroy();
  expect(buffer.destroy).toHaveBeenCalledOnce();
});

it('refuses an oversized table and a second band selection before it can overwrite an earlier draw', async () => {
  const { host, pipeline, draw, device, buffers } = await ready();
  const bands = visible(), limits = device.limits as { maxStorageBufferBindingSize: number };
  const limit = limits.maxStorageBufferBindingSize;
  host.picture.add({ name: 'point', needs: ['bindMatter'], bytes: 0, chipMs: null, destroy: vi.fn(),
    prepare: () => true,
    draw(frame) {
      limits.maxStorageBufferBindingSize = 1;
      expect(frame.bindMatter!(pipeline, 1, bands)).toMatchObject({ ok: false, error: { kind: 'matter-limit', limitBytes: 1 } });
      limits.maxStorageBufferBindingSize = limit;
      expect(frame.bindMatter!(pipeline, 1, bands).ok).toBe(true);
      expect(frame.bindMatter!(pipeline, 1, { ...bands, z: 1 })).toMatchObject({ ok: false, error: { kind: 'matter-bands' } });
      return true;
    },
  });
  draw();
  expect(buffers.mock.calls.filter(([descriptor]) => descriptor.label === 'Picture matter')).toHaveLength(1);
  host.destroy();
});

it('changes the upload when a row changes and releases a resized buffer before rebinding', async () => {
  const { host, draw, pipeline, write, buffers } = await ready();
  const bands = visible();
  let rows = [rock];
  host.picture.add({ name: 'surface', needs: ['material', 'bindMatter'], bytes: 0, chipMs: null, destroy: vi.fn(),
    prepare(frame) {
      rows.forEach((row, i) => expect(frame.material!(row)).toBe(i));
      return true;
    },
    draw(frame) { expect(frame.bindMatter!(pipeline, 1, bands).ok).toBe(true); return true; },
  });
  draw();
  rows = [ice];
  draw();
  rows = [ice, rock];
  draw();
  const held = buffers.mock.results.map(entry => entry.value).filter(buffer => buffer.label === 'Picture matter');
  expect(held).toHaveLength(2);
  expect(held[0].destroy).toHaveBeenCalledOnce();
  expect(write.mock.calls.filter(call => call[0] === held[0])).toHaveLength(2);
  expect(pipeline.getBindGroupLayout).toHaveBeenCalledTimes(2);
  host.destroy();
});
