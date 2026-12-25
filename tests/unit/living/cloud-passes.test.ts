import { beforeAll, expect, it } from 'vitest';
import { cloudAir, cloudSources, COSTS } from '../../../src/photometric/body/living/clouds';
import { AIR_FLOATS } from '../../../src/photometric/body/air';
import { Planet } from '../../../src/photometric/planet/planet';
import type { PageData } from '../../../src/photometric/planet/data';

beforeAll(() => { const all = new Proxy({}, { get: () => 1 }); for (const k of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage']) (globalThis as Record<string, unknown>)[k] ??= all; });
/** A device that makes nothing and answers everything. */
const device = () => {
  const made = (d: Record<string, unknown> = {}) => ({ ...d, width: (d.size as number[] | undefined)?.[0], height: (d.size as number[] | undefined)?.[1], createView: () => ({}), destroy() {} });
  return new Proxy({ queue: { writeTexture() {}, writeBuffer() {} }, lost: new Promise(() => {}), createComputePipelineAsync: (d: object) => Promise.resolve(made({ ...d })) } as Record<string, unknown>, { get: (t, k) => k in t ? t[k as string] : typeof k === 'string' && k.startsWith('create') ? made : undefined }) as unknown as GPUDevice;
};
const page = (n: number): PageData => ({ c: [1, 0, 0], e: [0, 1, 0], n: [0, 0, 1], texel: 1, size: n, landSize: 2, heights: new Uint16Array(4 * n * n), ext: new Uint16Array(4 * n * n), kind: new Uint8Array(4 * n * n), span: [new Uint16Array(4 * (n / 16) ** 2)], land: new Uint16Array(32), lo: new Float32Array(2 * (n / 16) ** 2), hi: new Float32Array(2 * (n / 16) ** 2) }) as unknown as PageData;

it('every cloud pass of a living planet has its bindings, the mixing of two states of the weather too', async () => {
  const t = new Float32Array(AIR_FLOATS); t[1] = 60; t[2] = 8; t[3] = -9;
  const pages = [page(32), page(32)], x = await Planet.create(device(), cloudSources(), cloudAir(t, 6200, [.1, .1, .1]), pages, new Int8Array(4), 64, 40, { ...COSTS.cheap.set });
  x.setStates(pages, [pages, pages]); x.setShare(.4);
  const ran: string[] = [], enc = { beginComputePass: ({ label }: { label: string }) => { let groups = 0; return { setPipeline: (p: unknown) => expect(p, label).toBeTruthy(), setBindGroup: () => { groups++; }, dispatchWorkgroups() {}, end: () => { expect(groups, label).toBeGreaterThan(0); ran.push(label); } }; } };
  for (const n of [1, 2]) x.frame(enc as unknown as GPUCommandEncoder, { at: [1, 0, 0], alt: 1, fwd: [0, 1, 0], up: [1, 0, 0], fov: 1 }, [1, 0, 0], n, false, false);
  expect(ran).toEqual(['cloud-blend', 'cloud-light', 'cloud-march', 'cloud-resolve', 'cloud-light', 'cloud-march', 'cloud-resolve']);
});

it('far cloud is stepped as finely as the page there: with the coarsest page\'s 32 km steps thin cloud before the sun showed as scales, a block of rays each', () => {
  const march = cloudSources()['cloud-march'], step = /let far_tx = ([^;]*);/.exec(march)![1]!;
  expect(step).toContain('column_at(p0, za).tx'); expect(step).not.toContain('P.pages');
  expect(march).toContain('clamp(ceil(run / far_tx), 1.0, f32(n2))');
});
