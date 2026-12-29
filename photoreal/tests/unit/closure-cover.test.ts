import { expect, it } from 'vitest';
import { CLOSURE_DEFAULTS, ClosurePages, closurePipes, type ClosureHost, type ClosureScene } from '../../src/photometric/volume/closure';
import { defaultCamera } from '../../src/rosse-core/camera';

Object.assign(globalThis, { GPUTextureUsage: { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }, GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 }, GPUShaderStage: { COMPUTE: 4 } });
// Stands for the GPU: every call returns it again.
const gpu: any = new Proxy(function () {}, { get: (_, k) => k === 'width' ? 95 : k === 'height' ? 60 : k === 'depthOrArrayLayers' ? 128 : k === Symbol.toPrimitive ? () => 0 : gpu, apply: () => gpu });

const make = () => {
  const host = { code: '', readCode: '', marchLayout: gpu, vtLayout: gpu, light() {},
    regions: { grid: () => ({ texture: gpu, tile: 16 }), group: gpu, fill() {} }, halton: () => .5 } as ClosureHost;
  const pages = new ClosurePages(gpu, 1512, 945, host, { ...gpu, clip: gpu, nearPlanes: [gpu, gpu], oldPlanes: [gpu, gpu, gpu], froxelTile: 16, froxelSlices: 128, starMap: gpu } as ClosureScene, closurePipes(gpu, host), CLOSURE_DEFAULTS);
  pages.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }]; return pages;
};
const obs = new Float32Array(76), view = (inclDeg: number, turn: number, zoom: number) => (n: number) => { const c = { ...defaultCamera(3024, 1890), inclDeg }; c.azDeg += turn * n; c.zoom *= .85 * (1 + zoom * n); return c; };

it('holds every ray of a steady move, from its first frame', () => {
  for (const inclDeg of [0, 32, 89]) for (const [turn, zoom] of [[1 / 6, .0027], [-1 / 6, .0027], [0, -.0012]] as const) {
    const pages = make(), at = view(inclDeg, turn, zoom);
    pages.note(at(0)); for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) pages.still(gpu, at(0), obs, 'k', gpu);
    pages.note(at(0)); for (let i = 1; i <= 120; i++) pages.frame(gpu, at(i), obs, 'k', gpu, gpu, gpu, gpu, gpu);
    expect(pages.stats.pages).toBeGreaterThan(1); expect(pages.stats.fills).toBe(0);
  }
});

it('holds them too when frames were drawn at rest before the move, or another move was stopped', () => {
  for (const [turn, zoom] of [[1 / 6, .0027], [0, -.0012]] as const) for (const before of ['rest', 'move']) {
    const pages = make(), at = view(0, turn, zoom), back = view(0, -turn, -zoom), draw = (c: ReturnType<typeof at>) => pages.frame(gpu, c, obs, 'k', gpu, gpu, gpu, gpu, gpu);
    pages.note(at(0)); for (let i = 1; i <= 20; i++) draw(before === 'rest' ? at(0) : back(20 - i));
    if (before === 'move') for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) { pages.note(at(0)); pages.still(gpu, at(0), obs, 'k', gpu); }
    const f0 = pages.stats.fills; for (let i = 1; i <= 60; i++) draw(at(i)); expect(pages.stats.fills - f0, `${before} ${turn}`).toBe(0);
  }
});
