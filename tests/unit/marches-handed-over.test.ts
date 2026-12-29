import { MARCH_WGSL } from '../../src/photometric/volume/march-wgsl';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { CLOSURE_DEFAULTS, ClosurePages, type ClosurePipes, pieces, type ClosureHost, type ClosureScene } from '../../src/photometric/volume/closure';
import { GpuClock, SUBMIT_BUDGET_MS } from '../../src/photometric/gpu/submit-budget';
import { defaultCamera } from '../../src/core/camera';
import { handMarch } from '../../tools/gpu-safe/hook.mjs';
import ts from 'typescript';
import { FAR_SKY, FarSky } from '../../src/photometric/volume/far-sky';
import { sunPose } from '../../src/photometric/milky-way';
import type { CameraState } from '../../src/core/camera';

const ROOT = fileURLToPath(new URL('../../', import.meta.url)), read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
const paced = read('tools/gpu-safe/paced.js'), MARCH = new RegExp(/marches: '([^']+)'/.exec(paced)![1]!.replace(/\\\\/g, '\\'));

Object.assign(globalThis, { GPUTextureUsage: { STORAGE_BINDING: 8, TEXTURE_BINDING: 4, COPY_DST: 2, COPY_SRC: 1 }, GPUBufferUsage: { UNIFORM: 64, COPY_DST: 8, STORAGE: 128 }, GPUShaderStage: { COMPUTE: 4 } });
/** Stands for the device: it notes each dispatch by its kernel, first row pair and size, and where the commands were cut. */
function bench(perRay: number | null) {
  const log: { kind: string; first: number; pairs: number; submit: number }[] = []; let submit = 0; const spent: number[] = [];
  const any: any = new Proxy(function () {}, { get: (_, k) => k === 'width' ? 95 : k === 'height' ? 60 : k === 'depthOrArrayLayers' ? 128 : k === Symbol.toPrimitive ? () => 0 : any, apply: () => any });
  const dev: any = any, pipe = (name: string): any => ({ name, getBindGroupLayout: () => any });
  const pipes: ClosurePipes = { buildL: any, uL: any, buildPipe: pipe('cl_build'), fillPipe: pipe('cl_fill'), nearPipe: pipe('cl_near'), readPipe: pipe('main') };
  const pass = () => { let pipe: any, at = 0; return { setPipeline: (p: any) => { pipe = p; }, setBindGroup: (i: number, _g: any, o?: number[]) => { if (i === 2 && o) at = o[0]! / 256; }, end() {}, dispatchWorkgroups: (_x: number, y: number) => { log.push({ kind: pipe.name, first: at, pairs: y, submit }); } }; };
  const enc: any = { beginComputePass: pass, copyTextureToTexture() {} };
  const host = { light() {}, regions: { grid: () => ({ texture: any, tile: 16 }), group: any, fill() {} }, halton: () => .5 } as ClosureHost;
  const pages = new ClosurePages(dev, 1512, 945, host, { ...any, clip: any, nearPlanes: [any, any], oldPlanes: [any, any, any], froxelTile: 16, froxelSlices: 128, starMap: any } as ClosureScene, pipes, { ...CLOSURE_DEFAULTS, inside: true });
  pages.discs = [{ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, centre: [0, 0, 0] }];
  const by = perRay === null ? undefined : { ms: (rays: number) => rays * perRay, budget: SUBMIT_BUDGET_MS, cut: (ms: number) => { spent.push(ms); submit++; } };
  return { pages, enc, any, log, spent, by };
}
const obs = new Float32Array(76), view = (n: number) => { const c = { ...defaultCamera(3024, 1890), inclDeg: 32 }; c.azDeg += n / 6; c.zoom *= .85 * (1 + .0027 * n); return c; };
const drive = (perRay: number | null, frames = 40) => { const b = bench(perRay); b.pages.note(view(0)); for (let i = 1; i <= frames; i++) b.pages.frame(b.enc, view(i), obs, 'k', b.any, b.any, b.any, b.by); return b; };

it('marches the same rows of a page in pieces as whole, each once and in order', () => {
  const rows = (b: ReturnType<typeof drive>) => b.log.filter(x => x.kind !== 'main').flatMap(x => Array.from({ length: x.pairs }, (_, i) => `${x.kind} ${x.first + i}`));
  const whole = drive(1e-9), cut = drive(2e-3); expect(cut.log.length).toBeGreaterThan(whole.log.length); expect(rows(cut)).toEqual(rows(whole));
});
it('keeps every submit of a page to the budget', () => { const b = drive(2e-3); expect(b.spent.length).toBeGreaterThan(20); expect(Math.max(...b.spent)).toBeLessThanOrEqual(SUBMIT_BUDGET_MS * 1.02); });
it('covers every row with pieces that fit', () => {
  for (const [n, ms] of [[1, 1e4], [473, 0], [473, 130], [473, 5e3], [7, 900]] as const) { const p = pieces(n, ms, 120); expect(p.flatMap(([y, k]) => Array.from({ length: k }, (_, i) => y + i))).toEqual(Array.from({ length: n }, (_, i) => i)); for (const [, k] of p) expect(k === 1 || ms * k / n <= 120).toBe(true); }
});
it('learns a dearer page from a submit over the budget, and not from short ones', async () => {
  let t = 0; const c = new GpuClock(() => t), send = async (rays: number, ms: number) => { let done!: () => void; c.track(new Promise<void>(r => { done = r; }), 'page', c.pageMs(rays)); t += ms; done(); await null; await null; };
  c.msPerPixel = 1e-4; const before = c.pageMs(1e5); for (let i = 0; i < 9; i++) await send(1e3, 5); expect(c.pageMs(1e5)).toBe(before);
  await send(5e5, 300); expect(c.pageMs(5e5)).toBeCloseTo(300, 6); for (let i = 0; i < 60; i++) await send(5e5, 20); expect(c.pageRays).toBeLessThan(1.3);
});
it('sends the passes of a frame one by one until they are known to be short, and again when they are not', async () => {
  let t = 0; const c = new GpuClock(() => t), send = async (kind: 'rest' | 'frame', ms: number) => { let done!: () => void; c.track(new Promise<void>(r => { done = r; }), kind, 0); t += ms; done(); await null; await null; };
  const frame = async (ms: number) => { if (c.splitRest) for (let i = 0; i < 9; i++) await send('rest', ms / 10); await send('frame', c.splitRest ? ms / 10 : ms); };
  expect(c.splitRest).toBe(true); for (let i = 0; i < 20; i++) await frame(100); expect(c.splitRest).toBe(true);
  for (let i = 0; i < 9; i++) await frame(20); expect(c.splitRest).toBe(false); await frame(300); expect(c.splitRest).toBe(true);
});

const shaders = readdirSync(join(ROOT, 'src/shaders'), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.wgsl'));
it('knows every kernel that walks a ray of the dust', () => {
  // The walk is m_march; whatever kernel reaches it by any function has to be one that paced.js cuts.
  const kernels: string[] = [];
  for (const f of shaders.filter(f => /dust-(volume|closure)-march\.wgsl$/.test(f))) {
    const code = (f.includes('closure') ? readFileSync(join(ROOT, 'src/shaders', f), 'utf8') : MARCH_WGSL).replace(/\/\/.*$/gm, ''), body = new Map([...code.matchAll(/fn (\w+)\([\s\S]*?\n}/g)].map(m => [m[1]!, m[0]]));
    const reaches = (n: string, seen = new Set<string>()): boolean => { if (n === 'm_march') return true; if (seen.has(n) || !body.has(n)) return false; seen.add(n); return [...body.get(n)!.slice(3 + n.length).matchAll(/\b(\w+)\(/g)].some(m => reaches(m[1]!, seen)); };
    for (const m of code.matchAll(/@compute[^{]*?fn (\w+)/g)) if (reaches(m[1]!)) kernels.push(`${f.includes('closure') ? 'closure march' : 'dust march'}/${m[1]}`);
  }
  expect(kernels).toEqual(expect.arrayContaining(['closure march/cl_build', 'closure march/cl_fill', 'closure march/cl_near', 'dust march/main']));
  for (const k of kernels) expect(MARCH.test(k), `${k}: paced.js does not know it as a march`).toBe(true);
  // No other shader walks it, but the one that sends four rays whatever the picture's size.
  expect(read('src/shaders/photometric/body/front.wgsl')).toMatch(/const FRONT_RAYS = 4u;\s*@compute @workgroup_size\(1\)/);
  for (const f of shaders) if (!/(dust-closure-march|\/march\/\w+|body\/front)\.wgsl$/.test(f)) expect(/\bm_march\(/.test(readFileSync(join(ROOT, 'src/shaders', f), 'utf8').replace(/\/\/.*$/gm, '')), f).toBe(false);
});
it('draws with those kernels only where a capture can cut them', () => {
  const plugin = handMarch();
  for (const f of ['src/photometric/dust-volume.ts', 'src/photometric/volume/closure.ts', 'src/photometric/volume/far-sky.ts']) expect(plugin.transform(read(f), join(ROOT, f))!.code).toContain('paced.march(p, key');
  const dust = read('src/photometric/dust-volume.ts'), used = [...dust.matchAll(/setPipeline\(([^)]*(?:light|dense1|denseN|prim|main|marchPipe)[^)]*)\)/g)].map(m => { const before = dust.slice(0, m.index); return `${[...before.matchAll(/^ {2}(?:private )?(?:async )?(\w+)\([^;]*$/gm)].at(-1)?.[1]}: ${m[1]}`; });
  expect(used).toEqual(['mainMarch: pipes.main', 'ksMarch: kp.light', 'ksMarch: kp.dense1', 'ksMarch: kp.denseN', 'ksMarch: kp.prim'].sort((a, b) => used.indexOf(a) - used.indexOf(b)));
  const page = read('src/photometric/volume/closure.ts'); for (const p of ['buildPipe', 'nearPipe', 'fillPipe']) expect(page).not.toContain(`setPipeline(this.${p})`);
});

it('hands over every file that draws with a march of the pages, found by itself and not from a list', () => {
  const plugin = handMarch(), files = readdirSync(join(ROOT, 'src/photometric'), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts')).map(f => `src/photometric/${f}`);
  const draws = files.filter(f => { const code = read(f); return /\bClosurePipes\b/.test(code) && /\b(buildPipe|fillPipe|nearPipe)\b/.test(code) && /\.dispatchWorkgroups\(/.test(code); });
  expect(draws).toEqual(expect.arrayContaining(['src/photometric/volume/closure.ts', 'src/photometric/volume/far-sky.ts']));
  for (const f of draws) expect(plugin.transform(read(f), join(ROOT, f))?.code, `${f} draws with a march's pipeline, and tools/gpu-safe/hook.mjs does not know it`).toContain('paced.march(p, key');
});
it('hands over every row of a tile of the far sky, whole and cut, and draws none of it beside', () => {
  const file = 'src/photometric/volume/far-sky.ts', src = read(file), own = FarSky.prototype as unknown as { marchRows: unknown }, was = own.marchRows, any: any = new Proxy(function () {}, { get: (_, k) => k === Symbol.toPrimitive ? () => 1 : any, apply: () => any });
  const thing = { createView: () => ({}) }, camera = { zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, panGal: [0, 0, 0], ...sunPose(0, 0, 40), width: 378, height: 236 } as unknown as CameraState;
  /** Rows of tiles by how they came: handed over, or drawn straight into the pass. */
  const run = (budget?: number) => {
    const handed: number[] = [], beside: string[] = []; let cuts = 0;
    (globalThis as { paced?: unknown }).paced = { on: true, march: (_p: unknown, _k: unknown, _w: number, _y: number, rows: number) => { handed.push(rows); } };
    const dev: any = { createTexture: ({ size }: { size: number[] }) => ({ width: size[0], height: size[1], destroy() {}, ...thing }), createBuffer: ({ size }: { size: number }) => ({ size, destroy() {} }), createBindGroup: () => ({}), queue: { writeBuffer() {} } };
    const pass = () => { let pipe = ''; return { setPipeline: (p: { name: string }) => { pipe = p.name; }, setBindGroup() {}, dispatchWorkgroups() { beside.push(pipe); }, end() {} }; }, enc: any = { beginComputePass: pass, copyTextureToTexture() {} };
    const host = { halton: () => .5, light() {}, regions: { grid: () => ({ texture: { ...thing, destroy() {} }, tile: 16 }), group: () => ({}), fill(p: any) { p.setPipeline({ name: 'regions' }); p.dispatchWorkgroups(1); } } } as unknown as ClosureHost;
    const sky = new FarSky(dev, host, { ...any, starMap: thing, starLayers: thing }, { buildL: any, uL: any, buildPipe: { name: 'cl_build' } as any }, { name: 'read', getBindGroupLayout: () => any } as any, { ...FAR_SKY, on: true, tiles: 2 }); sky.bind(thing as any, any, [any, any, any]);
    for (let i = 0; i < 4; i++) sky.frame(enc, camera, new Float32Array(80), 'k', 'v', true, any, budget === undefined ? undefined : { ms: (rays: number) => rays * 1e-3, budget, cut: () => { cuts++; } });
    return { handed: handed.reduce((a, b) => a + b, 0), pieces: handed.length, beside, cuts, tiles: sky.stats.tiles };
  };
  try {
    // Without the wrapper this very run draws it beside: the check can fail.
    expect(run().beside).toContain('cl_build');
    new Function('FarSky', ts.transpile((handMarch().transform(src, join(ROOT, file))!.code as string).slice(src.length)))(FarSky);
    for (const r of [run(), run(4)]) { expect(r.tiles).toBe(8); expect(r.handed).toBe(8 * 68); expect(r.beside).not.toContain('cl_build'); expect(r.beside).toContain('regions'); }
    const cut = run(4); expect(cut.cuts).toBeGreaterThan(0); expect(cut.pieces).toBeGreaterThan(8);
  } finally { own.marchRows = was; delete (globalThis as { paced?: unknown }).paced; }
});

it('has every dispatch and draw in the table of work, with what it grows by and what bounds it', () => {
  const table = JSON.parse(read('docs/gpu-work.json')) as { bounds: Record<string, string>; work: { file: string; pass: string; sites: number; grows: string; worst: string; bound: string }[] };
  const listed: Record<string, number> = {}, found: Record<string, number> = {};
  for (const w of table.work) { listed[w.file] = (listed[w.file] ?? 0) + w.sites; expect(table.bounds[w.bound], `${w.pass}: ${w.bound}`).toBeTruthy(); expect(w.grows && w.worst, w.pass).toBeTruthy(); }
  for (const dir of ['src/photometric', 'src/engine', 'src/kinds']) for (const f of readdirSync(join(ROOT, dir), { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts'))) {
    const n = [...read(`${dir}/${f}`).replace(/\/\/.*$/gm, '').matchAll(/\.(dispatchWorkgroups|dispatchWorkgroupsIndirect|draw|drawIndirect|drawIndexed)\(/g)].length; if (n) found[`${dir}/${f}`] = n;
  }
  expect(found, 'a dispatch or draw came or went: put it into docs/gpu-work.json with its bound').toEqual(listed);
});
