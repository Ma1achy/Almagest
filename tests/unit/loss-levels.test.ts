// What a lower level after a loss draws: less, but the same galaxy, with its brightest regions and stars where they were.
import { afterEach, expect, it, vi } from 'vitest';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { RendererOwner } from '../../src/photometric/renderer-owner';
import { catalogueKey, type RenderResources } from '../../src/photometric/renderer';
import type { ProceduralGalaxyParams } from '../../src/photometric/types';
import { INITIAL_SCENARIO } from '../../src/photometric/generated/config';
import { defaultSessionState } from '../../src/session/renderer-session';

afterEach(() => vi.unstubAllGlobals());
async function made() {
  const device = { limits: { maxTextureDimension2D: 8192, maxStorageBufferBindingSize: 1 << 27, maxBufferSize: 1 << 28 }, lost: new Promise(() => {}), addEventListener() {}, destroy() {}, pushErrorScope() {}, popErrorScope: async () => null };
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ limits: device.limits, features: new Set(), info: {}, requestDevice: async () => device }) } }); vi.stubGlobal('document', { getElementById: () => null });
  const drawn: { params: ProceduralGalaxyParams; pixels: number }[] = [];
  class Small { static createHierarchy() { return {}; } build() {} dispose() {} forget() {} freshScene() {} prepareEdit(p: unknown) { return p; } render(...a: unknown[]) { const c = a[1] as { width: number; height: number }; drawn.push({ params: a[0] as ProceduralGalaxyParams, pixels: c.width * c.height }); return {}; } }
  const owner = new RendererOwner({} as HTMLCanvasElement, Small as never as typeof RenderResources); await owner.init(); vi.spyOn(owner.gpu, 'notice').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {});
  const state = defaultSessionState(1600, 900, INITIAL_SCENARIO);
  return { owner, state, at: (tier: number) => { Object.assign(owner.gpu.lease!, { tier }); owner.render(state.params, state.camera, state.obs); return drawn.at(-1)!; } };
}

it('draws the same galaxy on every level, on fewer pixels', async () => {
  const { at } = await made(), all = [0, 1, 2].map(at);
  for (const x of all) expect(catalogueKey(x.params)).toBe(catalogueKey(all[0]!.params));
  expect(all[1]!.pixels / all[0]!.pixels).toBeCloseTo(1 / 2.25, 2); expect(all[2]!.pixels / all[0]!.pixels).toBeCloseTo(1 / 2.25 ** 2, 2);
});

it('counts another place as a moment nobody sees', async () => {
  const { owner } = await made(), unseen = vi.spyOn(owner.gpu, 'unseen'); owner.freshScene(); expect(unseen).toHaveBeenCalledOnce();
});

it('keeps the twenty brightest regions of the start scene where they are', async () => {
  const { at } = await made(), regions = (p: ProceduralGalaxyParams) => new Set([...generateProceduralSplats(structuredClone(p)).structureCtx.hii!.clusters].sort((a, b) => b.q - a.q).slice(0, 20).map(c => c.centre.map(x => x.toFixed(2)).join()));
  const full = regions(at(0).params), low = at(2).params; expect(full.size).toBeGreaterThan(10);
  expect([...regions(low)].filter(x => full.has(x))).toHaveLength(full.size);
  // Why the count of stars is not what a level lowers: a region is born with a star of the count, in their order, so fewer stars keep some regions where they are and lose most of the brightest.
  expect([...regions({ ...low, nStellar: 1800, nDustEmit: 1800 })].filter(x => full.has(x)).length).toBeLessThan(full.size / 2);
}, 240_000);
