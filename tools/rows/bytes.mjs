// Do two trees write the same bytes into the buffers that the shaders read? The engine's own writers run over a device that keeps every buffer in
// memory; each case of cases.mjs is run on both trees, and after each of its stages all buffers must agree, byte for byte.
//   node tools/rows/bytes.mjs <before> [after] [--only <case>]     two trees on disk; `after` is this tree if it is left out
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { cases } from './cases.mjs';

const args = process.argv.slice(2), cut = args.indexOf('--only'), only = cut >= 0 ? args[cut + 1] : '';
const [before, after = resolve(import.meta.dirname, '../..')] = cut >= 0 ? args.slice(0, cut) : args;
if (!before) { console.error('node tools/rows/bytes.mjs <before> [after] [--only <case>]'); process.exit(2); }

const G = globalThis, flags = (...names) => Object.fromEntries(names.map((n, i) => [n, 1 << i]));
G.GPUBufferUsage = flags('MAP_READ', 'MAP_WRITE', 'COPY_SRC', 'COPY_DST', 'INDEX', 'VERTEX', 'UNIFORM', 'STORAGE', 'INDIRECT', 'QUERY_RESOLVE');
G.GPUTextureUsage = flags('COPY_SRC', 'COPY_DST', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'RENDER_ATTACHMENT');
G.GPUShaderStage = flags('VERTEX', 'FRAGMENT', 'COMPUTE');
G.GPUMapMode = flags('READ', 'WRITE');

/** Anything a pass may ask of an object that does nothing. */
const thing = (more = {}) => new Proxy(function () {}, {
  get: (t, k) => k in more ? more[k] : k === 'then' || k === Symbol.iterator ? undefined : k === Symbol.toPrimitive ? () => 0 : (more[k] = thing()),
  set: (t, k, v) => { more[k] = v; return true; }, apply: () => thing(),
});
/** A device that keeps its buffers. What a shader would have made is a fixed pattern, so that copies of it are seen too. */
function memory() {
  const buffers = [], touched = new Set();
  const bytes = (data, from = 0, size) => {
    const step = ArrayBuffer.isView(data) ? data.BYTES_PER_ELEMENT ?? 1 : 1, a = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    return a.subarray(from * step, size === undefined ? undefined : (from + size) * step);
  };
  const into = (b, at, data) => { if (at < 0 || at % 4 || at + data.length > b.size) throw RangeError(`'${b.label}': ${data.length} bytes at ${at} of ${b.size}`); b.bytes.set(data, at); touched.add(b); };
  const encoder = () => thing({ copyBufferToBuffer: (a, from, b, to, n) => into(b, to, a.bytes.slice(from, from + n)), finish: () => thing(), beginComputePass: () => thing() });
  const device = {
    limits: new Proxy({}, { get: () => 2 ** 31 - 1 }), features: new Set(), lost: new Promise(() => {}), pushErrorScope() {}, popErrorScope: async () => null, addEventListener() {}, removeEventListener() {},
    queue: { writeBuffer: (b, at, data, from, size) => into(b, at, bytes(data, from, size)), writeTexture() {}, submit() {}, onSubmittedWorkDone: async () => {} },
    createBuffer: d => {
      const b = { label: d.label ?? `nameless ${buffers.length}`, size: d.size, bytes: new Uint8Array(d.size), destroy() {}, unmap() {}, mapAsync: async () => {}, getMappedRange: () => b.bytes.slice().buffer };
      if (d.usage & G.GPUBufferUsage.COPY_SRC && !(d.usage & G.GPUBufferUsage.COPY_DST)) new Float32Array(b.bytes.buffer, 0, d.size >> 2).forEach((_, i, f) => { f[i] = 1 + (i * 7919 % 1000) / 8; });
      buffers.push(b); return b;
    },
    createTexture: d => thing({ ...d, width: [d.size].flat()[0], height: [d.size].flat()[1] ?? 1 }), createCommandEncoder: encoder,
    createComputePipelineAsync: async () => thing(), createRenderPipelineAsync: async () => thing(),
    ...Object.fromEntries(['ShaderModule', 'BindGroupLayout', 'PipelineLayout', 'BindGroup', 'Sampler', 'ComputePipeline', 'RenderPipeline', 'QuerySet'].map(k => [`create${k}`, () => thing()])),
  };
  return { device, encoder, thing, buffers, touched };
}

const settle = async () => { for (let i = 0; i < 50; i++) await new Promise(r => setImmediate(r)); };
async function run(tree) {
  const root = resolve(tree), said = [];
  const server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-rows-${process.pid}`),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
  try {
    for (const [name, one] of Object.entries(cases)) {
      if (only && name !== only) continue;
      const m = memory();
      const stage = async (what, more = {}) => {
        await settle();
        const kept = m.buffers.filter(b => m.touched.has(b)).map((b, i) => [`${b.label}#${i}`, b.bytes.slice()]);
        for (const [k, v] of Object.entries(more)) kept.push([k, new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice()]);
        said.push({ at: `${name}: ${what}`, kept });
        m.touched.clear();
      };
      await one({ ...m, load: p => server.ssrLoadModule(`/src/${p}`), stage });
    }
  } finally { await server.close(); }
  return said;
}

const a = await run(before), b = await run(after);
let bad = 0;
if (a.length !== b.length) { bad++; console.log(`${a.length} stages before, ${b.length} after`); }
for (const [i, x] of a.entries()) {
  const y = b[i]; if (!y) break;
  const names = k => k.kept.map(([n, v]) => `${n} ${v.length}`).join(', ');
  if (x.at !== y.at || names(x) !== names(y)) { bad++; console.log(`${x.at} / ${y.at}: other stages or buffers\n  before: ${names(x)}\n  after:  ${names(y)}`); continue; }
  let size = 0;
  x.kept.forEach(([n, was], j) => {
    const is = y.kept[j][1], words = new Uint32Array(was.buffer), now = new Uint32Array(is.buffer), off = [];
    size += was.length;
    for (let w = 0; w < words.length; w++) if (words[w] !== now[w]) off.push(w);
    if (off.length) { bad++; const f = new Float32Array(was.buffer), g = new Float32Array(is.buffer); console.log(`${x.at}: '${n}' differs in ${off.length} words, first ${off.slice(0, 5).map(w => `${w} (${f[w]} -> ${g[w]})`).join(', ')}`); }
  });
  console.log(`${x.at}: ${x.kept.length} buffers, ${size} bytes`);
}
if (!a.length) { bad++; console.log('No case was run'); }
console.log(bad ? `NOT the same bytes: ${bad} differences.` : 'The same bytes.');
process.exit(bad ? 1 : 0);
