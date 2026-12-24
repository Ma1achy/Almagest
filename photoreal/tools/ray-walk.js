// Does a ray's walk through the tree always end? In the page (compile-wgsl.mjs calls it, in software): the march's own vt_begin and
// vt_walk on sound and on spoiled rows of one system. `open` walks the same ray without the caps, up to 1000 answers, to show which
// of the cases would go on for ever.
import { VT_SAMPLER_WGSL } from '/src/photometric/volume/fill.ts';
import field from '/src/shaders/photometric/dust-field.wgsl?raw';
import { VT_BINDINGS, VT_FRAME_BYTES, VT_STATS_BYTES, VtStatsWord } from '/src/photometric/volume/bindings.ts';
import { VT_NODE_WORDS, VtSystemFloat } from '/src/photometric/volume/layout.ts';
import { vtRootLevel } from '/src/photometric/volume/lattice.ts';
import { VtTree } from '/src/photometric/volume/tree.ts';

const code = `${field.replace(/^\/\/\s*#import.*$/gm, '')}
${VT_SAMPLER_WGSL}
struct Ask { o: vec4f, d: vec4f, t: vec4f }   // o.w t0, d.w t1; t: footprint and its rate, z: put the walk at w
@group(0) @binding(0) var<uniform> ask: Ask;
@group(0) @binding(1) var<storage, read_write> said: array<u32, 8>;
fn ask_cursor() -> VtCursor {
  var c = vt_begin(VtRay(ask.o.xyz, ask.o.w, ask.d.xyz, ask.d.w, ask.t.x, ask.t.y, 0.5, 0.0));
  if (ask.t.z > 0.0) { c.t = ask.t.w; }
  return c;
}
@compute @workgroup_size(1) fn walk_main() {
  var c = ask_cursor();
  said[0] = c.n_inst;
  var w: VtWalk;
  for (var i = 0u; i < 5000u; i++) {   // the test's own end: reached only if vt_walk never says done
    let span = vt_walk(&c, &w);
    if (w.done) { said[1] = 1u; break; }
  }
  said[2] = w.spans; said[3] = w.idle;
  var e = ask_cursor();
  for (var i = 0u; i < 1000u; i++) {
    let span = vt_next(&e, false);
    said[4] = i + 1u;
    if (span.n == 0u && span.t1 >= e.ray.t1) { said[5] = 1u; break; }
  }
}`;

export async function rayWalk() {
  const adapter = await navigator.gpu.requestAdapter(), dev = await adapter.requestDevice();
  const S = GPUBufferUsage.STORAGE, CD = GPUBufferUsage.COPY_DST, CS = GPUBufferUsage.COPY_SRC, U = GPUBufferUsage.UNIFORM;
  const module = dev.createShaderModule({ code }), errors = (await module.getCompilationInfo()).messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message}`);
  if (errors.length) return { errors, rows: [] };
  const pipe = await dev.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'walk_main' } });
  const buf = (data, usage) => { const b = dev.createBuffer({ size: data.byteLength, usage: usage | CD }); dev.queue.writeBuffer(b, 0, data); return b; };
  const tree = new VtTree();
  tree.addSystem({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale: 1, translation: [0, 0, 0], aabbLo: [-5, -5, -2], aabbHi: [5, 5, 2], rootLevel: vtRootLevel(5), maxLevel: 10, kpcPerUnit: 4, tableRow: 0, lightRow: 0 });
  const F = VtSystemFloat, across = { o: [-9, 0.3, 0.1], d: [1, 0, 0], t0: 0, t1: 1e20 };
  const every = (at, n, x) => s => { for (let i = 0; i < n; i++) s[at + i] = x; };
  const cases = {
    'a sound ray': {},
    'a sound ray from inside': { o: [0.1, 0.2, 0.01], d: [0.6, 0.8, 0] },
    'a ray that misses': { o: [-9, 30, 0] },
    'translation not a number': { spoil: every(F.localFromView + 12, 3, NaN) },
    'one axis of the translation not a number': { spoil: s => { s[F.localFromView + 13] = NaN; } },
    'transform not a number': { spoil: every(F.localFromView, 16, NaN) },
    'scale infinite': { spoil: s => { for (const i of [0, 5, 10]) s[F.localFromView + i] = Infinity; } },
    'translation infinite': { spoil: s => { s[F.localFromView + 12] = Infinity; } },
    'box infinite': { spoil: s => { every(F.aabbLo, 3, -Infinity)(s); every(F.aabbHi, 3, Infinity)(s); } },
    'box not a number': { spoil: every(F.aabbLo, 3, NaN) },
    'box without length': { spoil: s => { s[F.aabbHi] = s[F.aabbLo]; } },
    'an empty row': { spoil: s => s.fill(0) },
    'root level out of range': { spoil: s => { new Int32Array(s.buffer, s.byteOffset)[F.rootLo + 3] = 0x7fffffff; } },
    'ray without length': { t0: 5, t1: 5 },
    'ray not a number': { o: [NaN, 0, 0] },
    'direction not a number': { d: [NaN, NaN, NaN] },
    'direction zero': { d: [0, 0, 0] },
    'end not a number': { t1: NaN },
    'walk at a place that is not a number': { at: NaN },
    'walk at minus infinity': { at: -Infinity },
  };
  const nodes = buf(tree.nodes.subarray(0, tree.count * VT_NODE_WORDS), S), rows = [];
  for (const [name, c] of Object.entries(cases)) {
    const sys = tree.systemBuffer().slice(), q = { ...across, ...c };
    c.spoil?.(sys);
    const frame = new Uint32Array(VT_FRAME_BYTES / 4); frame[10] = 1; frame[11] = 0x80000000;
    const said = dev.createBuffer({ size: 32, usage: S | CS }), stats = dev.createBuffer({ size: VT_STATS_BYTES, usage: S | CS }), read = dev.createBuffer({ size: 32 + VT_STATS_BYTES, usage: CD | GPUBufferUsage.MAP_READ });
    const B = VT_BINDINGS, all = { [B.systems]: buf(sys, S), [B.nodes]: nodes, [B.frame]: buf(frame, U), [B.stats]: stats };
    dev.pushErrorScope('validation');
    const e = dev.createCommandEncoder(), p = e.beginComputePass();
    p.setPipeline(pipe);
    p.setBindGroup(0, dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: buf(new Float32Array([...q.o, q.t0, ...q.d, q.t1, 1e-6, 1e-3, 'at' in c ? 1 : 0, c.at ?? 0]), U) } }, { binding: 1, resource: { buffer: said } }] }));
    p.setBindGroup(1, dev.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: Object.entries(all).map(([b, buffer]) => ({ binding: +b, resource: { buffer } })) }));
    p.dispatchWorkgroups(1); p.end();
    e.copyBufferToBuffer(said, 0, read, 0, 32); e.copyBufferToBuffer(stats, 0, read, 32, VT_STATS_BYTES);
    dev.queue.submit([e.finish()]);
    const bad = await dev.popErrorScope(); if (bad) return { errors: [bad.message], rows };
    await read.mapAsync(GPUMapMode.READ);
    const w = new Uint32Array(read.getMappedRange());
    rows.push({ name, seen: w[0], done: w[1] === 1, spans: w[2], idle: w[3], open: w[4], openEnds: w[5] === 1, cut: w[8 + VtStatsWord.walkCut], mostSpans: w[8 + VtStatsWord.mostSpans], mostIdle: w[8 + VtStatsWord.mostIdle] });
  }
  dev.destroy();
  return { errors: [], rows };
}
