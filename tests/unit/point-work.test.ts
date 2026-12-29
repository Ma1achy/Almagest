import { expect, it } from 'vitest';
import { PointWork } from '../../src/engine/gpu/point-work';
import { POINT_BYTES, SOURCE_FLOATS } from '../../src/generated/abi';
import { StellarUpload } from '../../src/makers/galaxy/scene/stellar-upload';
import { StellarField } from '../../src/makers/galaxy/scene/stellar-footprint';
import { defaultSessionState } from '../../src/session/renderer-session';
import { generateGalaxyScene } from '../../src/makers/galaxy/procedural';
import { resolvedStarFracOf } from '../../src/makers/galaxy/scene/populations';

it('retains far galaxies by packed destination and refreshes them after the space is reused', () => {
  const work = new PointWork(), buffer = {} as GPUBuffer, writes: number[] = [];
  const queue: Pick<GPUQueue, 'writeBuffer'> = { writeBuffer(_, offset) { writes.push(offset); } };
  const far = { key: 'sky', records: new Float32Array(12), weights: Float32Array.of(1), weightKey: 'lens' };
  work.allocate(10);
  work.galaxies(queue, buffer, 8, 3, far);
  work.galaxies(queue, buffer, 8, 3, { ...far, weightKey: 'zoom', weights: Float32Array.of(.5) });
  expect(writes).toEqual([5 * 48]);
  work.galaxies(queue, buffer, 8, 2, far);
  work.galaxies(queue, buffer, 8, 2, undefined);
  work.galaxies(queue, buffer, 8, 2, far);
  work.galaxies(queue, buffer, 8, 2, { ...far, key: 'another sky' });
  work.forget();
  work.galaxies(queue, buffer, 8, 2, far);
  expect(writes).toEqual([5 * 48, 6 * 48, 6 * 48, 6 * 48, 6 * 48]);
});

it('uploads only changed weights including two separated edits and reactivation', () => {
  const work = new PointWork(), buffer = {} as GPUBuffer;
  const weights = new Float32Array(8192), sent = new Float32Array(weights.length);
  let bytes = 0;
  const queue = { writeBuffer(_: unknown, offset: number, raw: ArrayBuffer, at: number, n: number) {
    bytes += n;
    sent.set(new Float32Array(raw, at, n / 4), offset / 4);
  } } as GPUQueue;
  work.allocate(weights.length);
  const upload = () => work.upload(queue, buffer, weights, 0, weights.length);
  weights[0] = weights[weights.length - 1] = 1;
  upload(); expect(bytes).toBe(8);
  const version = work.version;
  upload(); expect(bytes).toBe(8); expect(work.version).toBe(version);
  weights[0] = 0; upload(); expect(bytes).toBe(12);
  weights[0] = 1; upload(); expect(bytes).toBe(16);
  expect(sent).toEqual(weights);
  work.forget();
  sent.fill(2);
  upload(); expect(sent).toEqual(weights);
});

it('uploads the field once per destination and restores CPU weights each time', () => {
  const { camera, params } = defaultSessionState(384, 320, 'spiral'), data = generateGalaxyScene(params);
  Object.assign(camera, { orbitDistance: 20912.27087115975, panGal: [0.95, 0.42, 0], inclDeg: 22, azDeg: 18, paDeg: 0, sensorShortMm: 6.4, framingCrop: 1, focalLength_mm: 1.28e7 });
  const reserved = resolvedStarFracOf(params, data.structureCtx), field = new StellarField(), weights = new Float32Array(65540);
  let bytes = 0;
  const offsets: number[] = [];
  const device = { queue: { writeBuffer: (_b: unknown, offset: number, _raw: ArrayBuffer, _from: number, length: number) => {
    offsets.push(offset); bytes += length;
  } } } as unknown as GPUDevice;
  const buffer = {} as GPUBuffer, put = (start = 0, target = buffer) => field.upload(device, target, start + 2, weights, data, camera, reserved, 2);
  const n = put(); expect(n).toBeGreaterThan(0);
  weights.fill(0); put(); expect(weights[1]).toBe(0); expect(weights[n+1]).toBe(1); expect(bytes).toBe(n*POINT_BYTES);
  put(2); put(2, {} as GPUBuffer); expect(bytes).toBe(n*POINT_BYTES*3);
  field.invalidateUpload(); put(); expect(bytes).toBe(n*POINT_BYTES*4);
  expect(offsets).toEqual([0, 2*POINT_BYTES, 2*POINT_BYTES, 0]);
});

it('compares projected records bitwise and rewrites the tail after it was occupied by another list', () => {
  const records = new Float32Array(SOURCE_FLOATS*5), u = new Uint32Array(records.buffer);
  const rows = new StellarUpload(), writes: [number, number][] = [];
  const queue = { writeBuffer(_b: unknown, offset: number, _src: unknown, _at: number, bytes: number) { writes.push([offset, bytes]); } } as GPUQueue;
  const dest = {} as GPUBuffer;
  const draw = (count = 5) => rows.write(queue, dest, 2, records, count, true);
  draw(); draw(); expect(writes).toEqual([[2*POINT_BYTES,5*POINT_BYTES]]);
  u[16] = 0x7fc00001; u[63] = 0x80000000;
  draw(); expect(writes.slice(1)).toEqual([[3*POINT_BYTES,POINT_BYTES],[5*POINT_BYTES,POINT_BYTES]]);
  u[5] = 1;
  draw(); expect(writes).toHaveLength(3);
  draw(4); draw(); expect(writes.slice(3)).toEqual([[6*POINT_BYTES,POINT_BYTES]]);
});
