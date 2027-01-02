import { afterEach, expect, it, vi } from 'vitest';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatHost, FlatScene } from '../../../../../src/engine/render/debug-picture/pass.gpu';
import { pointCode } from '../../../../../src/engine/render/debug-picture/points/pass.gpu';
import { starList } from '../../../../../src/engine/render/debug-picture/points/stars';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { Lease } from '../../../../../src/engine/render/gpu/lease.gpu';
import { STELLAR_POINT_FLOATS as stride, Word } from '../../../../../src/makers/cosmos/galaxy/types';
import { plugs } from '../../../../../src/session/plug/cards';
import { wholePart } from '../../../helpers/whole-part';
import { picturesOf } from '../../../../../src/session/plug/pictures';
import { NONE } from '../../../../../src/universe/common';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { valueOf } from '../../../names/value';
import { simulated } from '../../../session/device';

afterEach(() => vi.unstubAllGlobals());

it('carries the selected spectra to a held picture and shares the surface exposure while keeping marks independent', async () => {
  const { device, canvas, write } = simulated();
  const flat = valueOf(await FlatHost.create(device, canvas));
  const lease = new Lease(device, 1, vi.fn());
  const part = picturesOf(plugs, { seed: 1, how: NONE }).find(p => p.host === 'point')!;
  flat.picture.add(await wholePart(await part.open(lease)));
  const worker = new FlatScene(), scene = new FlatScene(), frames = flightFrames(1), camera = defaultCamera();
  const reading = makeFrame({ roots: [], levels: {} }, { frames, camera, address: frames.scene.id, time: 0n },
    { budget: 1, errorPx: 1 }, worker, true);
  const space = worker.space(frames.scene);
  const records = new Float32Array(3 * stride);
  for (let i = 0; i < 3; i++) {
    records.set([1, 0, 0], i * stride + Word.pos);
    records[i * stride + Word.log_amp] = 1;
  }
  worker.litStars = true;
  worker.mark(space, 0, 1, 0, 0, 2);
  starList(worker, space, records, 3, 0, undefined, new Float32Array([1, 0, .25]));
  worker.mark(space, 0, 0, 1, 0, 2);
  const transfer: ArrayBuffer[] = [];
  scene.apply(structuredClone({ spaces: worker.spaces, edits: worker.take(transfer) }, { transfer }));
  const surface = { bands: flat.light.bands, exposure: .5, wake: vi.fn(), covered: vi.fn(), vertices: {} as GPUBuffer };
  const frame = { scene, reading: { ...reading, bareEnds: worker.groups.map(g => g.count) }, camera, frames, force: false, surface };
  const paint = () => {
    flat.prepare(frame);
    flat.draw(frame);
    expect(reading.faults).toEqual([]);
    return write.mock.calls.filter(([b]) => b.label === 'Star points').at(-1)![2] as Float32Array;
  };
  const rows = paint();
  expect(rows.length).toBe(16);
  expect(rows[4]).toBeGreaterThan(0);
  expect(rows[4]! / rows[12]!).toBeCloseTo(4);
  const replay = () => flat.replay(scene, {} as GPUTextureView, {} as GPUTextureView);
  expect(replay()).toEqual([{ name: 'point', rows: 2 }, { name: 'Marks', rows: 2 }]);
  flat.layers = ['marks'];
  surface.exposure *= 2;
  expect(paint()[4]! / rows[4]!).toBeCloseTo(2);
  expect(replay().at(-1)).toEqual({ name: 'Marks', rows: 4 });
  flat.layers = [];
  paint();
  expect(replay()).toEqual([{ name: 'point', rows: 2 }]);
  flat.destroy();
});

it('shares the view binding and exposes one radiometric record per point', () => {
  const shader = new WgslReflect(pointCode());
  expect(shader.structs.find(s => s.name === 'Starlight')!.size).toBe(32);
  expect(shader.entry.vertex.find(f => f.name === 'pointVertex')!.resources.map(r => r.binding).sort()).toEqual([0,4]);
});
