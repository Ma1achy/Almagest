import { expect, it } from 'vitest';
import { StellarUpload } from '../../../../../../src/makers/galaxy/scene/stellar/upload.gpu';
import { StellarField } from '../../../../../../src/makers/galaxy/scene/stellar/footprint.gpu';
import { generateProceduralSplats } from '../../../../../../src/makers/galaxy/presets/procedural/index';
import { resolvedStarFracOf } from '../../../../../../src/makers/galaxy/scene/stellar/populations';
import { scenarioState } from '../../../../engine/config/scenario-state';

it('uploads the field once per destination and restores CPU weights each time', () => {
  const { camera, params } = scenarioState(384, 320, 'spiral'), data = generateProceduralSplats(params);
  Object.assign(camera, { orbitDistance: 20912.27087115975, panGal: [0.95, 0.42, 0], inclDeg: 22, azDeg: 18, paDeg: 0, sensorShortMm: 6.4, framingCrop: 1, focalLength_mm: 1.28e7 });
  const reserved = resolvedStarFracOf(params, data.structureCtx), field = new StellarField(), weights = new Float32Array(65540);
  let bytes = 0;
  const device = { queue: { writeBuffer: (_b: unknown, _o: number, _raw: ArrayBuffer, _from: number, length: number) => { bytes += length; } } } as unknown as GPUDevice;
  const buffer = {} as GPUBuffer, put = (start = 0, target = buffer) => field.upload(device, target, start, weights, data, camera, reserved);
  const n = put(); expect(n).toBeGreaterThan(0);
  weights.fill(0); put(); expect(weights[n-1]).toBe(1); expect(bytes).toBe(n*64);
  put(2); put(2, {} as GPUBuffer); expect(bytes).toBe(n*64*3);
  field.invalidateUpload(); put(); expect(bytes).toBe(n*64*4);
});

it('compares projected records bitwise and rewrites the tail after it was occupied by another list', () => {
  const records = new Float32Array(16*5), u = new Uint32Array(records.buffer);
  const rows = new StellarUpload(), writes: [number, number][] = [];
  const queue = { writeBuffer(_b: unknown, offset: number, _src: unknown, _at: number, bytes: number) { writes.push([offset, bytes]); } } as GPUQueue;
  const dest = {} as GPUBuffer;
  const draw = (count = 5) => rows.write(queue, dest, 2, records, count, true);
  draw(); draw(); expect(writes).toEqual([[128,320]]);
  u[16] = 0x7fc00001; u[63] = 0x80000000;
  draw(); expect(writes.slice(1)).toEqual([[192,64],[320,64]]);
  draw(4); draw(); expect(writes.slice(3)).toEqual([[384,64]]);
});
