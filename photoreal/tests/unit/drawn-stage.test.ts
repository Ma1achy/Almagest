/** The drawn stage on a device that only writes down what is asked of it: every mode binds just what its shaders read, and what a frame costs is counted. No picture is made. */
import { readFileSync } from 'node:fs';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { drawnScene, type DrawnScene } from '../../src/photometric/drawn/anchors';
import { keyShader } from '../../src/photometric/drawn/key';
import { oilShader } from '../../src/photometric/drawn/oil';
import { MODES, type ModeId } from '../../src/photometric/drawn/paper';
import { LAYERS, MOST, PATH_WORDS, PLACES, ballPaths, nearBalls, pencilPaths, pencilSeats, pencilShader } from '../../src/photometric/drawn/pencil';
import { BALL_FLOATS } from '../../src/photometric/body/frame';
import { DRAWN, DrawnStage, drawnShader, drawnUniform } from '../../src/photometric/drawn/stage';
import { thingsShader } from '../../src/photometric/drawn/things';
import { washShader } from '../../src/photometric/drawn/washes';
import { defaultParams, generateProceduralSplats } from '../../src/photometric/procedural';
import { defaultCamera, type CameraState } from '../../src/rosse-core/camera';

Object.assign(globalThis, { GPUBufferUsage: { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 }, GPUTextureUsage: { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 } });
type Used = Map<number, { type: string; access: string }>;
/** What each entry point reads or writes, from the shader's own text. */
const uses = (() => { const kept = new Map<string, Map<string, Used>>(); return (code: string, entry: string): Used => { let m = kept.get(code); if (!m) { m = new Map(); const e = (new WgslReflect(code) as any).entry; for (const f of [...e.vertex, ...e.fragment, ...e.compute]) m.set(f.name, new Map(f.resources.map((r: any) => [r.binding, { type: r.type.name, access: r.access }]))); kept.set(code, m); } const u = m.get(entry); if (!u) throw new Error('no entry point ' + entry); return u; }; })();
interface Made { label: string; dead: boolean; usage: number; size: number; format?: string; width: number; height: number }
function recorder() {
  const pipelines: string[] = [], wrong: string[] = [], work: { pass: string; vertices?: number; instances?: number; groups?: number }[] = []; let live = 0;
  const thing = (o: Partial<Made>, more = {}) => { live += o.size ?? 0; const m = { label: '', dead: false, usage: 0, size: 0, width: 0, height: 0, ...o, ...more, destroy() { if (!m.dead) live -= m.size; m.dead = true; } }; return m; };
  const pipe = (label: string, stages: { module: { code: string }; entryPoint: string }[]) => { pipelines.push(label); const need: Used = new Map(stages.flatMap(s => [...uses(s.module.code, s.entryPoint)])); return { label, need, getBindGroupLayout: () => ({ label, need }) }; };
  const bytes: Record<string, number> = { rgba16float: 8, r16float: 2, rgba8unorm: 4, bgra8unorm: 4, r8unorm: 1 };
  const pass = (label: string) => { let p: any, g: any; const go = (w: object) => { if (g?.pipe !== p) wrong.push(`${label}: group of ${g?.pipe?.label} with ${p?.label}`); for (const r of g?.holds ?? []) if (r.dead) wrong.push(`${label}: ${r.label} was destroyed`); work.push({ pass: p.label, ...w }); }; return { setPipeline(x: any) { p = x; }, setBindGroup(_: number, x: any) { g = { ...x, pipe: x.need === p.need ? p : x }; }, draw: (vertices: number, instances = 1) => go({ vertices, instances }), drawIndirect: () => go({ vertices: 4, instances: -1 }), dispatchWorkgroups: (x: number, y = 1) => go({ groups: x * y }), end() {} }; };
  const device = { queue: { writeBuffer(b: Made, at: number, a: ArrayBufferView) { if (b.dead || at + a.byteLength > b.size) wrong.push(`write past ${b.label}`); }, writeTexture() {} }, createShaderModule: (d: any) => ({ code: d.code }), createSampler: () => ({ sampler: true }),
    createBuffer: (d: any) => { const a = new ArrayBuffer(d.size); return thing({ label: d.label, usage: d.usage, size: d.size }, { getMappedRange: () => a, unmap() {} }); },
    createTexture: (d: any) => { const [w, h = 1, n = 1] = d.size; if (!(w > 0 && h > 0)) wrong.push('empty texture ' + d.label); const t = thing({ label: d.label, usage: d.usage, width: w, height: h, format: d.format, size: w * h * n * (bytes[d.format] ?? 16) }) as any; t.createView = () => ({ of: t }); return t; },
    createComputePipeline: (d: any) => pipe(d.label, [d.compute]), createRenderPipeline: (d: any) => pipe(d.label, [d.vertex, d.fragment]),
    createBindGroup: (d: any) => { const { need, label } = d.layout, has = new Map<number, any>(d.entries.map((e: any) => [e.binding, e.resource])), holds: Made[] = []; const a = [...need.keys()].sort((x: number, y: number) => x - y).join(), b = [...has.keys()].sort((x, y) => x - y).join(); if (a !== b) wrong.push(`${label}: reads ${a}, given ${b}`);
      for (const [k, r] of has) { const u = need.get(k); if (!u) continue; const m: Made = r.buffer ?? r.of; if (r.sampler) { if (u.type !== 'sampler') wrong.push(`${label}: sampler at ${k}`); continue; } holds.push(m); const store = /^texture_storage/.test(u.type), tex = /^texture/.test(u.type); if (tex !== !!r.of) wrong.push(`${label}: ${k} is ${u.type}`); const want = store ? 8 : tex ? 4 : (m.usage & 64) && r.buffer && !(m.usage & 128) ? 64 : 128; if (!(m.usage & want)) wrong.push(`${label}: ${m.label} may not be used at ${k}`); if (r.offset && r.offset % 256) wrong.push(`${label}: offset at ${k}`); } return { need, label, holds }; } };
  const enc = { beginComputePass: (d: any) => pass(d.label), beginRenderPass: (d: any) => pass(d.label), copyBufferToBuffer() {} }; return { device, enc, pipelines, wrong, work, bytes: () => live };
}
let scene: DrawnScene; const hand = JSON.parse(readFileSync(new URL('../../public/drawn/hand.json', import.meta.url), 'utf8')), view = (w: number, h: number, more: Partial<CameraState> = {}): CameraState => ({ ...defaultCamera(w, h), inclDeg: 45, azDeg: 30, ...more });
beforeAll(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.stubGlobal('fetch', () => new Promise(() => {})); scene = drawnScene(generateProceduralSplats(defaultParams({ seed: 11 })), DRAWN.anchors, 256, 160); }, 120000);
function stage() { const r = recorder(), s = new DrawnStage(r.device as any, '/') as any, t = (label: string, w: number, h: number, format: string) => r.device.createTexture({ label, size: [w, h], format, usage: 6 }); s.art = { dots: t('dots', 64, 64, 'r8unorm'), stars: t('stars', 64, 64, 'r8unorm'), paper: t('paper', 1024, 1024, 'rgba8unorm'), fill: [1], hand, count: [256, 160] }; s.blots = r.device.createBuffer({ label: 'hand', size: 4096, usage: 136 }); s.take('test', scene); return { ...r, s }; }
const frame = (r: ReturnType<typeof stage>, mode: ModeId, w: number, h: number, more?: Partial<CameraState>, balls?: Float32Array) => { r.work.length = 0; r.s.picture(w, h, 'rgba8unorm'); r.s.encode(r.enc as any, { of: null } as any, 'rgba8unorm', view(w, h, more), { mode }, { balls }); return r.work.slice(); };

describe('the stage on a device that only writes things down', () => {
  it('binds in every mode just what the shaders read, also after a change of size, mode and galaxy', () => { const r = stage(); for (const m of Object.keys(MODES) as ModeId[]) for (const [w, h] of [[960, 600], [1512, 945], [960, 600]] as const) frame(r, m, w, h); r.s.take('again', scene); for (const m of Object.keys(MODES) as ModeId[]) frame(r, m, 640, 400); expect(r.wrong).toEqual([]); r.s.destroy(); expect(r.bytes()).toBeLessThan(1e4); });
  it('makes the pipelines of a mode when it is chosen, and no others', () => { const r = stage(); expect(r.pipelines).toEqual([]); frame(r, 'graphite', 960, 600); expect(r.pipelines.filter(p => /oil|wash|drawn (wanted|vs_)/.test(p))).toEqual([]); const n = r.pipelines.length; frame(r, 'graphite', 960, 600); expect(r.pipelines.length).toBe(n); frame(r, 'ink', 960, 600); expect(r.pipelines.filter(p => /oil|^wash/.test(p))).toEqual([]); });
  it('costs a bounded number of strokes, and no more on a larger page', () => {
    const count = (w: number, h: number) => { const r = stage(); frame(r, 'wash', w, h); return { ...r.s.pencil.asked, vertices: r.work.reduce((n, x) => n + (x.vertices ?? 0) * Math.max(0, x.instances ?? 0), 0), groups: r.work.reduce((n, x) => n + (x.groups ?? 0), 0), megabytes: Math.round(r.bytes() / 1e6) }; }, a = count(960, 600), b = count(3024, 1890); console.info('pencil and watercolour, asked of the card at 960 x 600 and 3024 x 1890:', JSON.stringify([a, b]));
    expect(b.seats).toBeLessThan(MOST / 2); expect(b.seats).toBeLessThan(2.6 * a.seats); expect(b.paths).toBe(a.paths); expect(b.paths).toBeLessThan(900);
    for (const m of ['oil', 'watercolour', 'ink', 'chalk'] as ModeId[]) { const r = stage(); frame(r, m, 3024, 1890); console.info(m, 'at 3024 x 1890:', JSON.stringify(r.work.map(x => [x.pass, x.groups ?? [x.vertices, x.instances]])), Math.round(r.bytes() / 1e6), 'MB'); } }, 60000);
});

describe('pencil illustrations', () => {
  it('makes the same strokes for the same galaxy, arms in many', () => { const g = generateProceduralSplats(defaultParams({ seed: 11 })), a = pencilPaths(g.structureCtx), b = pencilPaths(g.structureCtx); expect(a).toEqual(b); expect(a.data.length).toBe(a.count * PATH_WORDS); expect(a.data.every(Number.isFinite)).toBe(true); expect(PLACES).toBe(13); let arms = 0; for (let i = 0; i < a.count; i++) if (a.data[i * PATH_WORDS + 3] === 1) arms++; expect(arms).toBeGreaterThanOrEqual(80); });
  it('keeps hatching on its place while the eye turns, and lets few strokes come or go', () => { const at = (az: number, more = {}) => { const u = drawnUniform(view(960, 600, { azDeg: az, ...more }), { mode: 'wash' }, 960, 600, 0, 0, 1024), s = pencilSeats(u, 960, 600, u[47]!, scene.pencil!), n = new Uint32Array(s.data.buffer), m = new Map<string, number[]>(); for (let i = 0; i < s.count; i++) if (n[12 * i + 9]! < 3) m.set(`${n[12 * i + 8]}:${n[12 * i + 9]}`, [...s.data.subarray(12 * i, 12 * i + 4)]); return m; }, a = at(30), b = at(30.25);
    let kept = 0; expect(a.size).toBeGreaterThan(200); for (const [k, v] of a) { const w = b.get(k); if (!w) { expect(v[3]!).toBeLessThan(.5); continue; } expect(w.slice(0, 3)).toEqual(v.slice(0, 3)); if (Math.abs(w[3]! - v[3]!) < .12) kept++; } expect(kept / a.size).toBeGreaterThan(.9); });
  it('draws a planet near by as a ball: its limb in many strokes on the outline, its hatching on the ground that faces the eye', () => {
    const t = new Float32Array(BALL_FLOATS), z = -6, u = drawnUniform(view(960, 600), { mode: 'wash' }, 960, 600, 0, 0, 1024), l = Math.hypot(1, .5, z); t.set([1 / l, .5 / l, z / l, l * 6000, 1 / l, 0, 6000, 0, 1 / 6, .5 / 6, 1]); t.set([.2, .9, .3], 20); u[15] = 1200; const [b] = nearBalls(t, BALL_FLOATS, u, 600); expect(b!.R).toBeGreaterThan(150); expect(b!.R).toBeLessThan(230);
    const paths = ballPaths([b!], 1), off: number[] = []; for (let i = 0; i < paths.length / PATH_WORDS; i++) for (let k = 1; k <= PLACES; k++) { const o = i * PATH_WORDS + 4 * k, x = u[3]! - paths[o]! / paths[o + 2]! * 1200, y = u[7]! - paths[o + 1]! / paths[o + 2]! * 1200; off.push(Math.hypot(x - b!.x, y - b!.y) - b!.R); } expect(paths.length / PATH_WORDS).toBe(28); expect(Math.max(...off.map(Math.abs))).toBeLessThan(14);
    const s = pencilSeats(u, 960, 600, 1, scene.pencil!, [b!]), n = new Uint32Array(s.data.buffer); let on = 0; for (let i = 0; i < s.count; i++) if (n[12 * i + 9]! > 4) { on++; const p = [0, 1, 2].map(k => s.data[12 * i + k]!), m = p.map((v, k) => v - b!.at[k]!); expect(Math.hypot(...m)).toBeCloseTo(1, 4); expect(m.reduce((a, v, k) => a - v * p[k]!, 0)).toBeGreaterThan(0); } expect(on).toBeGreaterThan(100); expect(on).toBeLessThan(2000);
    const r = stage(); frame(r, 'wash', 960, 600, undefined, t); frame(r, 'graphite', 960, 600); frame(r, 'wash', 960, 600, undefined, t); expect(r.wrong).toEqual([]); });
  it('gives the card the numbers the seats were made with', () => { const code = pencilShader(), row = new RegExp('const LONG = array<f32, 8>\\(([^)]*)\\)').exec(code)![1]!.split(',').map(Number); expect(row).toEqual(LAYERS.map(l => l.long)); });
});

it('writes shaders that a strict reader takes too', () => {
  // A browser wants brackets where shifts, bitwise and other signs meet; our own checker does not. That once cost the oil its picture.
  for (const code of [pencilShader(), oilShader(), washShader(), keyShader(), thingsShader(), drawnShader('cells'), drawnShader('marks'), drawnShader('page')]) for (const line of code.replace(/\/\*.*?\*\//g, '').split('\n').map(l => l.replace(/\/\/.*$/, ''))) {
    let l = line, was = ''; while (was !== l) { was = l; l = l.replace(/[A-Za-z_]\w*(<[^<>()]*>)?\([^()]*\)|\([^()]*\)|\[[^[\]]*\]/g, m => { mixed(m.slice(m.search(/[([]/) + 1, -1), line); return 'x'; }); } mixed(l, line); }
});
function mixed(text: string, line: string) { for (const part of text.split(/[;,{}]|&&|\|\||[^<>!=]=(?!=)/)) { const shift = />>|<</.test(part), bit = /[^&]&[^&]|[^|]\|[^|]|\^/.test(part), sum = /\w\s*[-+*/%]\s*\w/.test(part); if (shift && (bit || sum) || bit && sum) throw new Error(`brackets: ${part.trim()} in ${line.trim().slice(0, 200)}`); } }

it('lists every dispatch and draw of the drawn modes with its worst case and its bound', () => {
  const read = (f: string) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8'), table = JSON.parse(read('docs/gpu-work-drawn.json')) as { work: { file: string; pass: string; sites: number; grows: string; worst: string; bound: string }[] }, listed: Record<string, number> = {}, found: Record<string, number> = {};
  for (const w of table.work) { listed[w.file] = (listed[w.file] ?? 0) + w.sites; expect(w.pass && w.grows && w.worst && ['alone', 'fixed', 'cap', 'budget', 'load'].includes(w.bound), JSON.stringify(w)).toBeTruthy(); }
  for (const f of ['stage', 'key', 'things', 'oil', 'washes', 'pencil']) { const n = [...read(`src/photometric/drawn/${f}.ts`).replace(/\/\/.*$/gm, '').matchAll(/\.(dispatchWorkgroups|dispatchWorkgroupsIndirect|draw|drawIndirect|drawIndexed)\(/g)].length; if (n) found[`src/photometric/drawn/${f}.ts`] = n; } expect(found).toEqual(listed);
});
