import { valueOf } from '../../../../names/value';
import { beforeAll, expect, it } from 'vitest';
import { LivingClouds } from '../../../../../../src/kinds/land/planet/cloud/pass.gpu';
import { cloudAir, cloudSources, COSTS } from '../../../../../../src/kinds/land/planet/cloud/atmosphere';
import { AIR_FLOATS } from '../../../../../../src/makers/land/planet-sites/air';
import { Planet } from '../../../../../../src/kinds/land/planet/layer.gpu';
import type { PageData } from '../../../../../../src/kinds/land/planet/data';

beforeAll(() => { const all = new Proxy({}, { get: () => 1 }); for (const k of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUShaderStage']) (globalThis as Record<string, unknown>)[k] ??= all; });
const device = () => {
  const made = (d: Record<string, unknown> = {}) => ({ ...d, width: (d.size as number[] | undefined)?.[0], height: (d.size as number[] | undefined)?.[1], createView: () => ({}), destroy() {} });
  return new Proxy({ queue: { writeTexture() {}, writeBuffer() {} }, lost: new Promise(() => {}), createComputePipelineAsync: (d: object) => Promise.resolve(made({ ...d })) } as Record<string, unknown>, { get: (t, k) => k in t ? t[k as string] : typeof k === 'string' && k.startsWith('create') ? made : undefined }) as unknown as GPUDevice;
};
const page = (n: number): PageData => ({ c: [1, 0, 0], e: [0, 1, 0], n: [0, 0, 1], texel: 1, size: n, landSize: 2, heights: new Uint16Array(4 * n * n), ext: new Uint16Array(4 * n * n), kind: new Uint8Array(4 * n * n), span: [new Uint16Array(4 * (n / 16) ** 2)], land: new Uint16Array(32), lo: new Float32Array(2 * (n / 16) ** 2), hi: new Float32Array(2 * (n / 16) ** 2) }) as unknown as PageData;

it('every cloud pass of a living planet has its bindings, the mixing of two states of the weather too', async () => {
  const t = new Float32Array(AIR_FLOATS); t[1] = 60; t[2] = 8; t[3] = -9;
  const pages = [page(32), page(32)], x = valueOf(await Planet.create(device(), cloudSources(), cloudAir(t, 6200, [.1, .1, .1]), pages, new Int8Array(4), 64, 40, { ...COSTS.cheap.set }));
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

it('calls for another picture when its pages come after the map has changed: they are of no use, and the new ones are asked for in a picture', async () => {
  let calls = 0, asked = 0; const done: (() => void)[] = [];
  const store = { ask: () => { asked++; return new Promise(r => { done.push(() => r({ pages: [] })); }); } };
  const clouds = new LivingClouds(device(), store as never, () => { calls++; });
  const p = { gravity: 9.81, clouds: 'cheap' } as never, view = { at: [1, 0, 0], altKm: .012, right: [0, 1, 0], up: [1, 0, 0], fwd: [0, 0, 1], focalPx: 500, width: 64, height: 40, sun: [1, 0, 0], hours: 1 } as never;
  const draw = (globe: object) => clouds.update(p, globe as never, 6.4e6, view, () => new Float32Array(AIR_FLOATS), '', [.1, .1, .1]);
  draw({}); draw({}); expect(asked).toBe(1);
  calls = 0; done[0]!(); await new Promise(r => setTimeout(r));
  expect(calls).toBeGreaterThan(0); expect(clouds.settling).toBe(true);
});

it('names the failed cloud pass and releases the unfinished layer', async () => {
  const t = new Float32Array(AIR_FLOATS); t[1] = 60; t[2] = 8; t[3] = -9;
  const dev = device(), textures = dev.createTexture.bind(dev);
  let made = 0, freed = 0;
  dev.createTexture = d => {
    const texture = textures(d);
    made++;
    texture.destroy = () => { freed++; };
    return texture;
  };
  const cause = Error('invalid shader');
  dev.createComputePipelineAsync = async () => { throw cause; };
  const result = await Planet.create(dev, cloudSources(), cloudAir(t, 6200, [.1, .1, .1]), [page(32)], new Int8Array(4), 64, 40, { ...COSTS.cheap.set });
  expect(result).toMatchObject({ ok: false, error: { kind: 'pipeline', label: 'cloud-light', cause } });
  expect(made).toBeGreaterThan(0);
  expect(freed).toBe(made);
});
