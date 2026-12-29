import { expect, it } from 'vitest';
import { Atlas, CLOSURE_DEFAULTS, ClosurePages, touching, closurePipes, type ClosureHost, type ClosureScene } from '../../src/photometric/volume/closure';
import { defaultCamera } from '../../src/rosse-core/camera';

Object.assign(globalThis, { GPUTextureUsage: { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }, GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 }, GPUShaderStage: { COMPUTE: 4 } });
// Stands for the GPU: every call returns it again.
const gpu: any = new Proxy(function () {}, { get: (_, k) => k === 'width' ? 95 : k === 'height' ? 60 : k === 'depthOrArrayLayers' ? 128 : k === Symbol.toPrimitive ? () => 0 : gpu, apply: () => gpu });

const make = () => {
  const host = { code: '', readCode: '', vtLayout: gpu, light: () => {}, halton: () => .5, tiles: () => ({ work: gpu, indirect: gpu, most: 24000, prep: gpu, prepared: gpu }) } as ClosureHost;
  const pages = new ClosurePages(gpu, 1512, 945, host, { ...gpu, clip: gpu, still: [gpu, gpu, gpu], starMap: gpu, starLayers: gpu } as ClosureScene, closurePipes(gpu, host), CLOSURE_DEFAULTS);
  pages.table = gpu; pages.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }]; return pages;
};
const obs = new Float32Array(76), view = (inclDeg: number, turn: number, zoom: number) => (n: number) => { const c = { ...defaultCamera(3024, 1890), inclDeg }; c.azDeg += turn * n; c.zoom *= .85 * (1 + zoom * n); return c; };

it('holds every ray of a steady move, from its first frame', () => {
  for (const inclDeg of [0, 32, 89]) for (const [turn, zoom] of [[1 / 6, .0027], [-1 / 6, .0027], [0, -.0012]] as const) {
    const pages = make(), at = view(inclDeg, turn, zoom);
    pages.note(at(0)); for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) pages.still(gpu, at(0), obs, 'k', gpu);
    pages.note(at(0)); for (let i = 1; i <= 120; i++) pages.frame(gpu, at(i), obs, 'k', gpu);
    expect(pages.stats.pages).toBeGreaterThan(1); expect(pages.stats.fills).toBe(0);
  }
});

it('holds them too when frames were drawn at rest before the move, or another move was stopped', () => {
  for (const [turn, zoom] of [[1 / 6, .0027], [0, -.0012]] as const) for (const before of ['rest', 'move']) {
    const pages = make(), at = view(0, turn, zoom), back = view(0, -turn, -zoom), draw = (c: ReturnType<typeof at>) => pages.frame(gpu, c, obs, 'k', gpu);
    pages.note(at(0)); for (let i = 1; i <= 20; i++) draw(before === 'rest' ? at(0) : back(20 - i));
    if (before === 'move') for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) { pages.note(at(0)); pages.still(gpu, at(0), obs, 'k', gpu); }
    const f0 = pages.stats.fills; for (let i = 1; i <= 60; i++) draw(at(i)); expect(pages.stats.fills - f0, `${before} ${turn}`).toBe(0);
  }
});

it('serves an eye from two units out: past a galaxy, towards it, and turning the head', () => {
  const from = { ...defaultCamera(3024, 1890), mode: 'fly' as const, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 40 };
  for (const [z, step] of [[10, [.02, 0, 0]], [4, [.01, 0, 0]], [2.5, [.005, 0, 0]], [8, [0, 0, -.03]], [16, [0, 0, -.05]]] as const) {
    const pages = make(), at = (n: number) => ({ ...from, flyPos: [step[0] * n, step[1] * n, z + step[2] * n] as [number, number, number] });
    pages.note(at(0)); for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) pages.still(gpu, at(0), obs, 'k', gpu);
    pages.note(at(0)); for (let i = 1; i <= 100; i++) expect(pages.frame(gpu, at(i), obs, 'k', gpu), `${z} at ${i}`).toBe(true);
    expect(pages.stats.whole).toBe(0); expect(pages.stats.fills).toBeLessThan(6);
  }
});

it('marches no more of the picture than a galaxy takes up', () => {
  const from = { ...defaultCamera(3024, 1890), mode: 'fly' as const, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 40 }, half = [14.4, 8] as const;
  for (const z of [40, 160, 1000, 1e4]) for (const x of [0, .3 * z]) {
    const pages = make(), at = (n: number) => ({ ...from, flyPos: [x + z * 1e-3 * n, 0, z * (1 - 2e-3 * n)] as [number, number, number] });
    pages.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0], half }];
    pages.note(at(0)); for (let k = 0; k < 40 && !pages.ready(at(0), 'k'); k++) pages.still(gpu, at(0), obs, 'k', gpu);
    pages.note(at(0)); for (let i = 1; i <= 100; i++) expect(pages.frame(gpu, at(i), obs, 'k', gpu), `${z} at ${i}`).toBe(true);
    expect(pages.stats.whole).toBe(0); expect(pages.stats.fills, `${x} ${z}`).toBe(0);
    const wide = 945 / 2 / Math.tan(20 * Math.PI / 180) * 2 * 14.4 / (.8 * z - 8); // texels across its box from the last eye
    expect(pages.stats.texels).toBeLessThan(Math.min(1704 * 1137, (1.25 * wide + 24) ** 2));
  }
});

it('hands every row of a slice to the tile kernels once, in stripes no longer than their queues', () => {
  const most = 24000, wrote: number[][] = [], dev: any = new Proxy({}, { get: (_, k) => k === 'queue' ? { writeBuffer: (b: any, _: number, d: Uint32Array) => { if (b?.label === 'page rows') wrote.push([...d]); } }
    : k === 'createBuffer' ? (x: any) => ({ ...x, destroy() {} }) : gpu });
  const host = { code: '', readCode: '', vtLayout: gpu, light: () => {}, halton: () => .5, tiles: () => ({ work: gpu, indirect: gpu, most, prep: gpu, prepared: gpu }) } as ClosureHost;
  const pages = new ClosurePages(dev, 1512, 945, host, { ...gpu, clip: gpu, still: [gpu, gpu, gpu], starMap: gpu, starLayers: gpu } as ClosureScene, closurePipes(dev, host), CLOSURE_DEFAULTS), at = view(0, 1 / 6, .0027);
  pages.table = gpu; pages.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }];
  pages.note(at(0)); expect(pages.frame(gpu, at(1), obs, 'k', gpu)).toBe(true); // one whole page
  expect(pages.stats.whole).toBe(1); expect(wrote.length).toBeGreaterThan(1);
  let next = 0; for (const [first, rows, queue, wide] of wrote) { expect(first).toBe(next); expect(queue).toBe(most); expect(rows! / 2 * Math.ceil(wide! / 16)).toBeLessThanOrEqual(most); next += rows!; }
  expect(next).toBe(2 * Math.ceil((pages as any).subjects[0].front.size[1] / 2));
});

it('gives out the atlas without overlap, and takes it back', () => {
  const a = new Atlas(1024, 512), got = [[1000, 200, 4], [300, 100, 1], [300, 100, 1], [64, 64, 2], [300, 250, 4]].map(([w, h, n]) => a.take(w!, h!, n!)!), cells = new Set<string>();
  for (const b of got) for (let z = 0; z < 4; z++) if (b.mask >> z & 1) for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) { const k = `${b.x / 32 + x} ${b.y / 32 + y} ${z}`; expect(cells.has(k)).toBe(false); cells.add(k); }
  expect(a.take(1000, 300, 4)).toBeNull();
  for (const b of got) a.free(b);
  expect(a.take(1024, 512, 4)).toEqual({ x: 0, y: 0, z: 0, w: 32, h: 16, mask: 15 });
});

it('keeps pages for each of a group of galaxies, far apart in size, and one for two that touch', () => {
  const disc = (x: number, y: number, z: number, scale = 1) => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale, centre: [x, y, z], half: [14.4, 8] as const });
  const group = [disc(0, 0, 0), disc(80, 30, -160, .6), disc(-700, 300, -3000), disc(-712, 300, -3000)];
  expect(touching(group)).toEqual([[0], [1], [2, 3]]);
  const from = { ...defaultCamera(3024, 1890), mode: 'fly' as const, flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 40 };
  const pages = make(), at = (n: number) => ({ ...from, flyPos: [.04 * n, 0, 40 - .08 * n] as [number, number, number] }), draw = (c: ReturnType<typeof at>) => pages.frame(gpu, c, obs, 'k', gpu);
  pages.apart = true; pages.discs = group;
  pages.note(at(0)); for (let k = 0; k < 100 && !pages.ready(at(0), 'k'); k++) pages.still(gpu, at(0), obs, 'k', gpu);
  expect(pages.ready(at(0), 'k')).toBe(true);
  for (let i = 1; i <= 100; i++) { expect(draw(at(i))).toBe(true); expect(pages.stats.drawn).toBeGreaterThanOrEqual(3); }
  expect(pages.stats.whole).toBe(0); expect(pages.stats.fills).toBe(0);
});

it('patches a page where the head turns fast', () => {
  const from = { ...defaultCamera(3024, 1890), mode: 'fly' as const, fovYDeg: 40, flyPos: [0, 0, 12] as [number, number, number] };
  const at = (deg: number) => { const h = deg * Math.PI / 360; return { ...from, flyQuat: [0, Math.sin(h), 0, Math.cos(h)] as [number, number, number, number] }; };
  const pages = make(); pages.note(at(-20)); for (let k = 0; k < 40 && !pages.ready(at(-20), 'k'); k++) pages.still(gpu, at(-20), obs, 'k', gpu);
  for (let i = 1; i <= 40; i++) expect(pages.frame(gpu, at(-20 + .8 * i), obs, 'k', gpu)).toBe(true);
  expect(pages.stats.whole).toBe(0); expect(pages.stats.fills).toBeLessThan(20);
});
