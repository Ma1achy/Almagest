import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';
import { recording } from '../gpu/recording';

type Used = Map<number, { type: string; access: string }>;
const uses = (() => {
  const kept = new Map<string, Map<string, Used>>();
  return (code: string, entry: string): Used => {
    let m = kept.get(code);
    if (!m) {
      m = new Map();
      const e = new WgslReflect(code).entry;
      for (const f of [...e.vertex, ...e.fragment, ...e.compute]) m.set(f.name, new Map(f.resources.map(r => [r.binding, { type: r.type.name, access: r.access }])));
      kept.set(code, m);
    }
    const u = m.get(entry);
    if (!u) throw new Error('no entry point ' + entry);
    return u;
  };
})();
interface Made { label: string; dead: boolean; usage: number; size: number; format?: string; width: number; height: number }
type RecordedStage = { module: { code: string }; entryPoint: string };
interface Layout { label: string; need: Used }
interface Group extends Layout { holds: Made[] }
type Resource = { sampler: true } | { buffer: Made; offset?: number } | { of: Made };
interface Bindings { layout: Layout; entries: { binding: number; resource: Resource }[] }
interface Texture { label: string; usage: number; size: [number, number?, number?]; format: string }
export function recorder() {
  const pipelines: string[] = [], wrong: string[] = [], work: { pass: string; vertices?: number; instances?: number; groups?: number }[] = []; let live = 0;
  const thing = (o: Partial<Made>, more = {}) => {
    live += o.size ?? 0;
    const m = { label: '', dead: false, usage: 0, size: 0, width: 0, height: 0, ...o, ...more, destroy() { if (!m.dead) live -= m.size; m.dead = true; } };
    return m;
  };
  const pipe = (label: string, stages: RecordedStage[]) => {
    pipelines.push(label);
    const need: Used = new Map(stages.flatMap(s => [...uses(s.module.code, s.entryPoint)]));
    return { label, need, getBindGroupLayout: () => ({ label, need }) };
  };
  const bytes: Record<string, number> = { rgba16float: 8, r16float: 2, rgba8unorm: 4, bgra8unorm: 4, r8unorm: 1 };
  const pass = (label: string) => {
    let p: Layout, g: (Group & { pipe: Layout }) | undefined;
    const go = (w: object) => {
      if (g?.pipe !== p) wrong.push(`${label}: group of ${g?.pipe?.label} with ${p?.label}`);
      for (const r of g?.holds ?? []) if (r.dead) wrong.push(`${label}: ${r.label} was destroyed`);
      work.push({ pass: p.label, ...w });
    };
    return {
      setPipeline(x: Layout) { p = x; },
      setBindGroup(_: number, x: Group) { g = { ...x, pipe: x.need === p.need ? p : x }; },
      draw: (vertices: number, instances = 1) => go({ vertices, instances }),
      drawIndirect: () => go({ vertices: 4, instances: -1 }),
      dispatchWorkgroups: (x: number, y = 1) => go({ groups: x * y }),
      end() {} };
  };
  const device = { queue: {
    writeBuffer(b: Made, at: number, a: ArrayBufferView) { if (b.dead || at + a.byteLength > b.size) wrong.push(`write past ${b.label}`); },
    writeTexture() {} }, createShaderModule: (d: GPUShaderModuleDescriptor) => ({ code: d.code }), createSampler: () => ({ sampler: true }),
    createBuffer: (d: GPUBufferDescriptor) => { const a = new ArrayBuffer(d.size);
    return thing({ label: d.label, usage: d.usage, size: d.size }, { getMappedRange: () => a, unmap() {} }); },
    createTexture: (d: Texture) => {
      const [w, h = 1, n = 1] = d.size;
      if (!(w > 0 && h > 0)) wrong.push('empty texture ' + d.label);
      const t = thing({ label: d.label, usage: d.usage, width: w, height: h, format: d.format, size: w * h * n * (bytes[d.format] ?? 16) });
      return Object.assign(t, { createView: () => ({ of: t }) });
    },
    createComputePipelineAsync: async (d: {
      label: string;
      compute: RecordedStage }) => pipe(d.label, [d.compute]), createRenderPipelineAsync: async (d: {
      label: string;
      vertex: RecordedStage;
      fragment: RecordedStage }) => pipe(d.label, [d.vertex, d.fragment]),
    createBindGroup: (d: Bindings) => { const { need, label } = d.layout,
      has = new Map<number, Resource>(d.entries.map(e => [e.binding, e.resource])),
      holds: Made[] = [];
    const a = [...need.keys()].sort((x: number, y: number) => x - y).join(), b = [...has.keys()].sort((x, y) => x - y).join();
    if (a !== b) wrong.push(`${label}: reads ${a}, given ${b}`);
      for (const [k, r] of has) {
        const u = need.get(k);
        if (!u) continue;
        if ('sampler' in r) { if (u.type !== 'sampler') wrong.push(`${label}: sampler at ${k}`); continue; }
        const m = 'buffer' in r ? r.buffer : r.of;
        holds.push(m);
        const store = /^texture_storage/.test(u.type), tex = /^texture/.test(u.type);
        if (tex !== ('of' in r)) wrong.push(`${label}: ${k} is ${u.type}`);
        const want = store ? 8 : tex ? 4 : (m.usage & 64) && 'buffer' in r && !(m.usage & 128) ? 64 : 128;
        if (!(m.usage & want)) wrong.push(`${label}: ${m.label} may not be used at ${k}`);
        if ('offset' in r && r.offset && r.offset % 256) wrong.push(`${label}: offset at ${k}`);
      }
      return { need, label, holds }; } };
  const enc = { beginComputePass: (d: { label: string }) => pass(d.label), beginRenderPass: (d: { label: string }) => pass(d.label), copyBufferToBuffer() {} };
  return {
    device: recording<GPUDevice>(device),
    enc: recording<GPUCommandEncoder>(enc),
    pipelines, wrong, work, bytes: () => live,
  };
}
