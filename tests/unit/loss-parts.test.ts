// Parts of a picture that take the graphics card long: which are on the screen, how they are cut, and how they are left out.
import { afterEach, expect, it, vi } from 'vitest';
import { pixelsOf, type BodyFrame } from '../../src/photometric/body/frame';
import { LivingPass } from '../../src/photometric/body/living/pass';
import type { Part } from '../../src/photometric/gpu/losses';
import { RendererOwner } from '../../src/photometric/renderer-owner';
import type { RenderResources } from '../../src/photometric/renderer';
import type { ObsState } from '../../src/photometric/types';
import { defaultSessionState } from '../../src/session/renderer-session';

afterEach(() => vi.unstubAllGlobals());

it('sends waves and clouds of a living planet apart, and nothing where there are none', () => {
  const run = (waves: boolean, showing: boolean) => { const did: string[] = [];
    LivingPass.prototype.encode.call({ waves: { encode: () => { if (waves) did.push('waves'); return waves; } }, clouds: { encode: () => did.push('clouds') }, showing } as never, {} as never, () => did.push('|')); return did.join(' '); };
  expect(run(true, true)).toBe('waves | clouds |'); expect(run(false, true)).toBe('clouds |'); expect(run(true, false)).toBe('waves |'); expect(run(false, false)).toBe('');
});

it('knows which spheres are in the picture', () => {
  const see = (at: number[], radiusKm = 6000) => pixelsOf({ order: [{ radiusM: radiusKm * 1e3 }], eyeKm: [at], width: 1600, height: 900, focal: 1000 } as never as BodyFrame, 0);
  expect(see([0, 0, -20000])).toBeCloseTo(1000 * Math.asin(.3), 6); expect(see([0, 0, 20000])).toBe(0); expect(see([60000, 0, -20000])).toBe(0);
  // A point of light is not what stopped the card; the ground under one's feet may be.
  expect(see([0, 0, -1e8])).toBe(0); expect(see([0, 6000.002, 0])).toBe(900);
});

it('draws without the parts that are left out, until they are switched off or another is chosen', async () => {
  const device = { limits: { maxTextureDimension2D: 8192, maxStorageBufferBindingSize: 1 << 27, maxBufferSize: 1 << 28 }, lost: new Promise(() => {}), addEventListener() {}, destroy() {}, pushErrorScope() {}, popErrorScope: async () => null };
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ limits: device.limits, features: new Set(), info: {}, requestDevice: async () => device }) } }); vi.stubGlobal('document', { getElementById: () => null });
  const drawn: ObsState[] = [];
  class Small { static createHierarchy() { return {}; } build() {} dispose() {} forget() {} prepareEdit(p: unknown) { return p; } render(...a: unknown[]) { drawn.push(a[2] as ObsState); return {}; } }
  const owner = new RendererOwner({} as HTMLCanvasElement, Small as never as typeof RenderResources); await owner.init();
  const { params, camera, obs } = defaultSessionState(640, 480, 'spiral'), draw = (more: Partial<ObsState>) => { owner.render(params, camera, { ...obs, ...more }); return drawn.at(-1)!; }, films = { filmDevice: 'portra', darkMatter: true } as const;
  expect(draw(films)).toMatchObject(films);
  owner.gpu.leftOut.leave(['film', 'dark matter'] satisfies Part[], owner.gpu.parts);
  for (let i = 0; i < 3; i++) { const o = draw(films); expect([o.filmDevice, o.darkMatter]).toEqual([undefined, undefined]); }
  draw({ filmDevice: 'portra' }); expect(draw(films).darkMatter).toBe(true); expect(draw(films).filmDevice).toBeUndefined();
  owner.askFor('film'); expect(draw(films).filmDevice).toBe('portra');
});
