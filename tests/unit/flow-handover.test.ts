// Between the string of points and the volume (engine/volume/flow.ts flowWeight).
import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { cameraFocalPx, defaultCamera } from '../../src/core/camera';
import { PointWork } from '../../src/engine/gpu/point-work';
import { POINT_BYTES } from '../../src/generated/abi';
import { FLOW_FAR, FLOW_NEAR, FLOW_SLOTS, FlowLibrary, FlowScene, flowWeight, placeFlow, type FlowSpec } from '../../src/engine/volume/flow';
import { loadPiece, spec } from './flow-fixture';

it('moves from points to volume without a gap', async () => {
  const { head } = await loadPiece();
  const p = placeFlow(spec, head, 4), length = p.cell * head.dims[0], at = (px: number) => flowWeight(p, head.dims, [p.centre[0] + length * 1000 / px, p.centre[1], p.centre[2]], 1000);
  expect(at(FLOW_FAR * .99).weight).toBe(0);
  expect(at(FLOW_NEAR * 1.01).weight).toBe(1);
  expect(at(50).weight).toBeCloseTo(.5, 6);
  expect(at(50).px).toBeCloseTo(50, 6);
});

describe('a scene of flows', () => {
  const G = globalThis as Record<string, unknown>;
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  let written: { buffer: unknown; offset: number; data: Float32Array }[] = [];
  const queue = { writeBuffer: (buffer: unknown, offset: number, data: Float32Array) => { written.push({ buffer, offset, data: data.slice() }); }, writeTexture: () => {}, submit: () => {} };
  const device = { queue, createBuffer: (d: object) => ({ ...d, destroy() {} }), createTexture: (d: object) => ({ ...d, destroy() {} }), createSampler: () => ({}) } as unknown as GPUDevice;
  const scene = async (specs: FlowSpec[], fetched: () => Promise<Response>) => {
    for (const k of ['GPUBufferUsage', 'GPUTextureUsage']) G[k] ??= new Proxy({}, { get: () => 1 });
    vi.stubGlobal('fetch', fetched);
    written = [];
    const s = new FlowScene(new FlowLibrary(device));
    s.set(specs, 4);
    await s.ready();
    return s;
  };
  const file = async () => new Response(fs.readFileSync(new URL('../../src/makers/galaxy/physics/data/flow-young-star.flow', import.meta.url)));
  const points = {} as GPUBuffer, target = {} as GPUBuffer;
  const work = new PointWork();
  work.allocate(4096);
  const run = (s: FlowScene, px: number, fieldCount = 0) => {
    const cam = { ...defaultCamera(1600, 900), sensorShortMm: undefined, focalLength_mm: undefined, orbitDistance: undefined, mode: 'fly' as const, fovYDeg: 40, flyQuat: [0, 0, 0, 1] as [number, number, number, number] };
    const length = spec.lengthPc! / 4000, d = length * cameraFocalPx(cam) / px;
    cam.flyPos = [spec.centre[0], spec.centre[1], spec.centre[2] + d];
    const weights = new Float32Array(4096), q = queue as unknown as GPUQueue;
    const writeWeights = (first: number, end: number) => work.upload(q, target, weights, first, end);
    return { slots: s.upload(q, points, writeWeights, weights, 100, cam, fieldCount), weights: weights.subarray(100) };
  };

  it('packs flow points after the field prefix and leaves the full weights in place at rest', async () => {
    const s = await scene([spec], file);
    work.forget();
    run(s, 50, 20);
    expect(written.find(w => w.buffer === points)?.offset).toBe(80 * POINT_BYTES);
    expect(written.find(w => w.buffer === target)?.offset).toBe(100 * 4);
    const total = written.length;
    run(s, 50, 20);
    expect(written).toHaveLength(total);
    run(s, 50, 30);
    expect(written).toHaveLength(total + 1);
    expect(written.at(-1)?.offset).toBe(70 * POINT_BYTES);
  });

  it('uploads a flow uniform only when its projected record changes', async () => {
    const s = await scene([spec], file);
    s.marchReady = true;
    s.holds = () => true;
    const count = () => written.filter(w => w.buffer === s.library.uniforms).length;
    run(s, 50);
    const before = count();
    expect(before).toBeGreaterThan(0);
    run(s, 50); expect(count()).toBe(before);
    run(s, 55); expect(count()).toBe(before + 1);
  });

  it('keeps every flow whole at every size, and leaves it points where the octree has no room', async () => {
    const s = await scene([spec, { ...spec, seed: 8 }], file);
    s.marchReady = true;
    for (const px of [20, 45, 50, 55, 400]) for (const room of [true, false]) {
      s.holds = () => room;
      const { slots, weights } = run(s, px);
      expect(slots).toBe(2 * FLOW_SLOTS);
      for (const o of [0, FLOW_SLOTS]) {
        const volume = weights[o]!, point = weights[o + 3]!;
        expect(volume + point).toBeCloseTo(1, 6);
        expect(volume > 0).toBe(room && px > FLOW_FAR);
        expect(weights[o + FLOW_SLOTS - 1]).toBe(1); // the star never fades
      }
      expect(s.prims).toHaveLength(room && px > FLOW_FAR ? 2 : 0);
    }
    s.marchReady = false;
    expect(run(s, 400).weights[0]).toBe(0);
    expect(s.pending).toBe(false);
  });
  it('waits for nothing when a piece cannot be had', async () => {
    const s = await scene([spec], async () => new Response(null, { status: 404 }));
    expect(s.pending).toBe(false);
    expect(errors).toHaveBeenCalled();
    s.marchReady = true;
    s.holds = () => true;
    expect(run(s, 400).weights.slice(0, FLOW_SLOTS).every(w => w === 0)).toBe(true);
  });
});
