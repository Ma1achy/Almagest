// Every shader text and pipeline of one tree, as the engine's own code asks a device for them. The device here only writes down.
//   node tools/checks/bindings/record.mjs <tree> <out.json> [query of the page]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { faultsOf, usedBy } from './bindings.mjs';

const root = resolve(process.argv[2] ?? '.'), out = process.argv[3];
const { createServer } = await import(pathToFileURL(createRequire(join(root, 'package.json')).resolve('vite')).href.replace('index.cjs', 'dist/node/index.js'));

// What a browser has and node lacks. The flags have their real values: they are part of a layout.
const G = globalThis, flags = (...names) => Object.fromEntries(names.map((n, i) => [n, 1 << i]));
G.GPUBufferUsage = flags('MAP_READ', 'MAP_WRITE', 'COPY_SRC', 'COPY_DST', 'INDEX', 'VERTEX', 'UNIFORM', 'STORAGE', 'INDIRECT', 'QUERY_RESOLVE');
G.GPUTextureUsage = flags('COPY_SRC', 'COPY_DST', 'TEXTURE_BINDING', 'STORAGE_BINDING', 'RENDER_ATTACHMENT');
G.GPUShaderStage = flags('VERTEX', 'FRAGMENT', 'COMPUTE');
G.GPUMapMode = flags('READ', 'WRITE');
Object.defineProperty(G, 'navigator', { configurable: true, value: { hardwareConcurrency: 4, userAgent: '', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } } });
const never = new Promise(() => {});
G.fetch = () => never;
G.location = new URL(`http://here/${process.argv[4] ?? ''}`);

/** A call that makes a shader or a pipeline: its file is noted, for the list of places that nothing here reaches. */
const MAKES = /\.create(ShaderModule|(Compute|Render)Pipeline(Async)?)\(/, MAKES_ALL = new RegExp(MAKES, 'g');
const GROUPS = /\.createBindGroup\(/g, groupPlaces = new Set(), groupSites = new Set();
const places = new Set(), sites = new Set(), modules = new Map(), pipelines = [];
let setting = '';
const sha = s => createHash('sha1').update(s).digest('hex').slice(0, 16);
/** Anything a pass may ask of an object that draws nothing. */
const thing = (more = {}) => new Proxy(function () {}, {
  get: (t, k) => k in more ? more[k] : k === 'then' ? undefined : k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? undefined : (more[k] = k === 'width' || k === 'height' || k === 'depthOrArrayLayers' || k === 'size' ? 1 : thing()),
  set: (t, k, v) => { more[k] = v; return true; }, apply: () => thing(),
});
const plain = l => l === undefined || typeof l === 'string' ? l ?? null : { groups: l.groups };
const stage = s => s && { module: modules.get(s.module.id) && s.module.id, entry: s.entryPoint ?? null, constants: s.constants ? Object.fromEntries(Object.entries(s.constants).filter(e => e[1] !== undefined).sort()) : null, targets: s.targets ?? null, buffers: s.buffers ?? null };
const pipeline = kind => d => {
  pipelines.push({ setting, kind, label: d.label ?? '', layout: plain(d.layout), compute: stage(d.compute), vertex: stage(d.vertex), fragment: stage(d.fragment),
    primitive: d.primitive ?? null, depthStencil: d.depthStencil ?? null, multisample: d.multisample ?? null });
  const stages = [['compute', d.compute], ['vertex', d.vertex], ['fragment', d.fragment]].filter(([, s]) => s), name = d.label || stages.map(([, s]) => s.entryPoint ?? '?').join(' and ');
  const used = d.layout === 'auto' ? stages.flatMap(([kind, s]) => usedBy(modules.get(s.module.id).code, kind, s.entryPoint)) : null;
  return thing({ getBindGroupLayout: group => used ? { auto: { pass: name, group, used } } : d.layout?.groups?.[group] ? { entries: d.layout.groups[group] } : {} });
};
const bindFaults = new Map(); let bindGroups = 0;
const givenKind = r => typeof r?.resourceKind === 'string' ? r.resourceKind : typeof r === 'object' && r?.buffer ? 'buffer' : null;
const bindGroup = d => {
  if (d.layout?.auto) {
    const { pass, group, used } = d.layout.auto; bindGroups++;
    for (const f of faultsOf(pass, group, used, [...d.entries].map(e => ({ binding: e.binding, kind: givenKind(e.resource) })))) bindFaults.set(f, bindFaults.get(f) ?? setting);
  }
  return thing();
};
const features = new Set(['timestamp-query', 'float32-blendable', 'float32-filterable', 'shader-f16', 'subgroups']);
const device = () => { const one = {
  from: file => { sites.add(file); return one; }, groupsAt: place => { groupSites.add(place); return one; },
  features, limits: new Proxy({}, { get: () => 2 ** 31 - 1 }), lost: never, pushErrorScope() {}, popErrorScope: async () => null, addEventListener() {}, removeEventListener() {}, destroy() {},
  queue: thing({ onSubmittedWorkDone: () => never }),
  createShaderModule(d) { const id = sha(d.code), m = modules.get(id) ?? { code: d.code, labels: [] }; if (!m.labels.includes(d.label ?? '')) m.labels.push(d.label ?? ''); modules.set(id, m); return { id, getCompilationInfo: async () => ({ messages: [] }) }; },
  createBindGroupLayout: d => ({ entries: d.entries.map(e => ({ ...e })).sort((a, b) => a.binding - b.binding) }),
  createPipelineLayout: d => ({ groups: d.bindGroupLayouts.map(l => l?.entries ?? null) }),
  createComputePipeline: d => pipeline('compute')(d), createRenderPipeline: d => pipeline('render')(d),
  createComputePipelineAsync: async d => pipeline('compute')(d), createRenderPipelineAsync: async d => pipeline('render')(d),
  createBuffer: d => thing({ size: d.size, label: d.label ?? '', getMappedRange: () => new ArrayBuffer(d.size), mapAsync: () => never, destroy() {} }),
  createTexture: d => { const s = Array.isArray(d.size) ? d.size : [d.size.width, d.size.height, d.size.depthOrArrayLayers]; return thing({ createView: () => thing({ resourceKind: 'texture' }), width: s[0], height: s[1] ?? 1, depthOrArrayLayers: s[2] ?? 1, format: d.format, mipLevelCount: d.mipLevelCount ?? 1 }); },
  createSampler: () => thing({ resourceKind: 'sampler' }), createBindGroup: bindGroup, createQuerySet: () => thing(), createCommandEncoder: () => thing(), createRenderBundleEncoder: () => thing(),
}; return one; };

const server = await createServer({ root, configFile: join(root, 'vite.config.ts'), configLoader: 'runner', envFile: false, logLevel: 'error', cacheDir: join(process.env.TMPDIR ?? tmpdir(), `vite-moves-${process.pid}`),
  plugins: [{ name: 'who binds', enforce: 'post', transform: (code, id) => id.startsWith(`${root}/src/`) && code.includes('.createBindGroup(')
    ? { code: code.replace(GROUPS, (call, at) => { const place = `${id.slice(root.length + 1)}: ${code.slice(at, at + 160).replace(/\s+/g, ' ')}#${[...code.slice(0, at).matchAll(GROUPS)].length + 1}`; groupPlaces.add(place); return `.groupsAt(${JSON.stringify(place)})${call}`; }), map: null } : null },
  { name: 'who asks', enforce: 'post', transform: (code, id) => id.startsWith(`${root}/src/`) && MAKES.test(code)
    ? { code: code.replace(MAKES_ALL, (call, ...m) => { const s = `${id.slice(root.length + 1)}: ${code.slice(0, m.at(-2)).split('\n').at(-1).trim().slice(-50)}${call}${code.slice(m.at(-2) + call.length).split('\n').slice(0, 2).join(' ').replace(/\s+/g, ' ').slice(0, 90)}`; places.add(s); return `.from(${JSON.stringify(s)})${call}`; }), map: null } : null }],
  server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
const load = p => server.ssrLoadModule(`/src/${p}`);
const quiet = console.error, said = [];
console.error = (...a) => said.push(a.map(x => x?.stack ?? String(x)).join(' '));
process.on('unhandledRejection', e => said.push(`unhandled: ${e?.stack ?? e}`));
const failed = {};
const { settings } = await import('./settings.mjs');
const settle = async () => { for (let i = 0; i < 400; i++) await new Promise(r => setImmediate(r)); };
for (const [name, run] of Object.entries(settings)) {
  setting = name;
  const n = pipelines.length, m = modules.size;
  said.length = 0;
  try { await run({ load, device, thing, settle }); await settle(); } catch (e) { failed[name] = String(e?.stack ?? e); }
  if (said.length) failed[name] = [failed[name], ...said].filter(Boolean).join('\n');
  if (!failed[name] && pipelines.length === n && modules.size === m) failed[name] = 'asked for nothing';
}
console.error = quiet;
for (const p of pipelines) for (const s of [p.compute, p.vertex, p.fragment]) if (s?.entry && !new RegExp(`\\bfn\\s+${s.entry}\\b`).test(modules.get(s.module).code)) failed[p.setting] = `${failed[p.setting] ?? ''}\nno function ${s.entry} in its text`;
// Files that no setting even loads.
const unread = [];
const walk = d => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith('.ts') && MAKES.test(readFileSync(p, 'utf8'))) { const f = relative(root, p); if (![...places].some(x => x.startsWith(`${f}: `))) unread.push(f); } } };
walk(join(root, 'src'));
await server.close();
const groupsUnread = [...groupPlaces].filter(p => !groupSites.has(p));
const result = { groupsUnread, bindFaults: [...bindFaults.keys()], bindGroups, modules: Object.fromEntries(modules), pipelines, failed, unreached: [...unread, ...[...places].filter(p => !sites.has(p))] };
if (out) writeFileSync(out, JSON.stringify(result));
console.log(`${modules.size} texts, ${pipelines.length} pipelines, ${Object.keys(settings).length} settings; not reached: ${result.unreached.length}`);
for (const u of result.unreached) console.log(`  not reached: ${u}`);
for (const [k, v] of Object.entries(failed)) console.log(`FAILED ${k}: ${v.slice(0, 1200)}`);
console.log(`${bindGroups} bind groups over automatic layouts compared with their texts; ${bindFaults.size} faults; made at ${groupSites.size} places, ${groupsUnread.length} places in the files loaded not reached`);
for (const [f, where] of bindFaults) console.log(`BINDING ${f} (${where})`);
process.exit(Object.keys(failed).length || bindFaults.size ? 1 : 0);
