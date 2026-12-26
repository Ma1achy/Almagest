// Builds maps and draws objects with the renderer's own shaders in a bare WebGPU page: used by gallery.mjs (pictures, counts) and
// bench.html (times). `sc` is what scene.ts writes.
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const f16 = v => { const f = new Float32Array([v]), x = new Uint32Array(f.buffer)[0], s = x >>> 16 & 0x8000, e = (x >>> 23 & 255) - 112, m = x >>> 13 & 1023; return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | e << 10 | m; };
const words = b64 => { const s = atob(b64), b = new Uint8Array(s.length); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); return b.buffer; };
export async function lab(sc) {
  const ad = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), timing = ad.features.has('timestamp-query');
  const d = await ad.requestDevice({ requiredFeatures: timing ? ['timestamp-query'] : [], requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  d.addEventListener('uncapturederror', e => console.log('GPU error', e.error.message.slice(0, 900)));
  const U = GPUBufferUsage, S = U.STORAGE | U.COPY_DST | U.COPY_SRC, T = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, C = GPUShaderStage.COMPUTE;
  const buf = (data, usage) => { const b = d.createBuffer({ size: Math.max(16, data.byteLength), usage: usage | U.COPY_DST }); d.queue.writeBuffer(b, 0, data); return b; };
  const tex3 = (size, data) => { const t = d.createTexture({ size, dimension: '3d', format: 'rgba16float', usage: T }); if (data) d.queue.writeTexture({ texture: t }, Uint16Array.from(data, f16), { bytesPerRow: 8 * size[0], rowsPerImage: size[1] }, size); return t; };
  const n = sc.stirN, N = n + 1, stir = new Float32Array(8 * N ** 3);
  for (let i = 0; i < N ** 3; i++) { const o = i % N % n + n * (Math.floor(i / N) % N % n + n * (Math.floor(i / N / N) % n)); const to = i % N + 2 * N * Math.floor(i / N); for (let c = 0; c < 4; c++) stir[4 * to + c] = sc.stir[4 * o + c]; for (let c = 0; c < 3; c++) stir[4 * (to + N) + c] = sc.flow[3 * o + c]; }
  const shells = d.createTexture({ size: sc.shellAtlas, format: 'rgba16float', usage: T }), tiles = tex3(sc.tiles);
  d.queue.writeTexture({ texture: tiles }, Uint16Array.from(stir, f16), { bytesPerRow: 16 * N, rowsPerImage: N }, [2 * N, N, N]);
  const tables = d.createBuffer({ size: 16 * sc.tableRows, usage: S }), nodes = d.createBuffer({ size: 4 * sc.nodeWords, usage: S }), prims = d.createBuffer({ size: 96 * sc.primsMax, usage: S });
  d.queue.writeBuffer(tables, 0, new Float32Array(words(sc.tables)));
  const un = b => ({ buffer: { type: 'uniform' }, resource: { buffer: b } }), ro = b => ({ buffer: { type: 'read-only-storage' }, resource: { buffer: b } }), t2 = t => ({ texture: {}, resource: t.createView() }), t3 = t => ({ texture: { viewDimension: '3d' }, resource: t.createView() });
  const items = { 0: ro(buf(Uint32Array.from(sc.systems), S)), 1: ro(nodes), 2: ro(prims), 3: ro(tables), 6: un(buf(new Uint32Array(12), U.UNIFORM)),
    15: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }, 16: t3(tex3([64, 64, 4], sc.lut)),
    17: { buffer: { type: 'storage' }, resource: { buffer: d.createBuffer({ size: 16, usage: S }) } }, 22: { texture: { viewDimension: '2d-array' }, resource: d.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: T }).createView({ dimension: '2d-array' }) },
    23: { sampler: {}, resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) }, 25: t3(tiles), 26: t2(shells) };
  const group = keep => { const ks = Object.keys(items).filter(k => keep(+k)), layout = d.createBindGroupLayout({ entries: ks.map(k => { const { resource, ...l } = items[k]; return { binding: +k, visibility: C, ...l }; }) });
    return { layout, bind: d.createBindGroup({ layout, entries: ks.map(k => ({ binding: +k, resource: items[k].resource })) }) }; };
  const forBuild = group(k => k < 26), forMarch = group(() => true);
  const jobL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 256 } }, ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' } }))] });
  const compile = async (code, layouts) => { const m = d.createShaderModule({ code }), layout = d.createPipelineLayout({ bindGroupLayouts: layouts });
    for (const x of (await m.getCompilationInfo()).messages) if (x.type === 'error') console.log('WGSL error', x.lineNum, x.message, code.split('\n')[x.lineNum - 1]);
    return entryPoint => d.createComputePipelineAsync({ layout, compute: { module: m, entryPoint } }); };
  const shotL = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }] });
  const buildOf = await compile(sc.build, [jobL, forBuild.layout]), pipes = {}, marches = {};
  await Promise.all([...new Set(sc.objects.flatMap(o => o.prims.flatMap(p => p.passes ? [...p.passes.shape, ...p.passes.light].map(x => x.entry) : [])))].map(async e => { pipes[e] = await buildOf(e); }));
  for (const [name, code] of Object.entries(sc.march)) marches[name] = await (await compile(sc.common + code, [shotL, forMarch.layout]))('shoot');
  const read = async (b, size) => { const r = d.createBuffer({ size, usage: U.MAP_READ | U.COPY_DST }), e = d.createCommandEncoder(); e.copyBufferToBuffer(b, 0, r, 0, size); d.queue.submit([e.finish()]); await r.mapAsync(GPUMapMode.READ); const a = r.getMappedRange().slice(0); r.destroy(); return a; };
  const own = p => 16 * p.row;
  async function build(p) {
    if (p.kind !== 'shell') { d.queue.writeTexture({ texture: tiles, origin: [p.origin[0], sc.nebulaeAt + p.origin[1], p.origin[2]] }, new Uint16Array(words(p.texels)), { bytesPerRow: 8 * p.size[0], rowsPerImage: p.size[1] }, p.size);
      d.queue.writeTexture({ texture: tiles, origin: [p.coarseAt[0], sc.nebulaeAt + p.coarseAt[1], p.coarseAt[2]] }, new Uint16Array(words(p.coarse)), { bytesPerRow: 8 * 34, rowsPerImage: 34 }, [34, 34, 20]); return; }
    const work = d.createBuffer({ size: 4 * p.work, usage: S }), cells = d.createBuffer({ size: p.cells, usage: S }), state = d.createBuffer({ size: 64, usage: S }), jobs = buf(new Uint8Array(words(p.job)), U.UNIFORM);
    const bind = d.createBindGroup({ layout: jobL, entries: [{ binding: 0, resource: { buffer: jobs, size: 256 } }, ...[work, cells, state].map((buffer, i) => ({ binding: i + 1, resource: { buffer } }))] });
    const e = d.createCommandEncoder();
    for (const [passes, texture, origin, size, bytesPerRow] of [[p.passes.shape, shells, p.shapeAt, p.shapeSize, p.shapeRow], [p.passes.light, shells, p.lightAt, p.lightSize, p.lightRow]]) {
      const c = e.beginComputePass(); c.setBindGroup(1, forBuild.bind);
      for (const q of passes) { c.setPipeline(pipes[q.entry]); c.setBindGroup(0, bind, [256 * q.block]); c.dispatchWorkgroups(q.x, q.y); }
      c.end(); e.copyBufferToTexture({ buffer: cells, bytesPerRow }, { texture, origin }, size);
    }
    e.copyBufferToBuffer(state, 0, tables, own(p), 16); e.copyBufferToBuffer(state, 48, tables, own(p) + 44, 4); d.queue.submit([e.finish()]);
    p.state = [...new Float32Array(await read(state, 64))]; for (const b of [work, cells, state, jobs]) b.destroy();
  }
  /** Maps, rows and prims of one object with all it is drawn with. */
  async function load(o) {
    const all = new Float32Array(24 * o.prims.length), kinds = new Uint32Array(all.buffer);
    o.prims.forEach((p, i) => { all.set(p.prim, 24 * i); kinds[24 * i + 3] = p.kind === 'shell' ? 7 : 8; d.queue.writeBuffer(tables, own(p), new Float32Array(p.rows)); });
    d.queue.writeBuffer(prims, 0, all);
    const nd = new Uint32Array(sc.nodeWords); nd[8] = o.prims.length << 20 >>> 0; d.queue.writeBuffer(nodes, 0, nd);
    for (const p of o.prims) await build(p);
    return o.prims.map(p => p.state);
  }
  /** Which way an object is looked at: axes on the sky. */
  const axes = (view, roll) => { const l = Math.hypot(view[0], view[1]) || 1, r = [-view[1] / l, view[0] / l, 0], w = cross(view, r), c = Math.cos(roll), s = Math.sin(roll), right = r.map((x, i) => c * x + s * w[i]); return { right, down: cross(view, right), fwd: view }; };
  const target = (w, h) => d.createBuffer({ size: 32 * w * h, usage: S });
  /** Draws from `eye` (double precision, local units) into `to`; focal in pixels; globules: rows for the nebula seen, or none. */
  function shoot({ eye, right, down, fwd, focal, w, h, far, frame = 0, jitter = [0, 0], to, march = 'plain', globules, stamps }) {
    const single = eye.map(Math.fround), eyeRows = new Float32Array(8); eyeRows.set(single); eyeRows.set(eye.map((x, i) => x - single[i]), 4);
    d.queue.writeBuffer(tables, 16 * sc.placeRow, eyeRows);
    if (globules) d.queue.writeBuffer(tables, 16 * globules.first, globules.rows);
    const u = buf(Float32Array.of(...single, focal, ...right, 0, w, h, 0, 0, ...down, far, ...fwd, frame, 0, 0, ...jitter), U.UNIFORM), e = d.createCommandEncoder(), p = e.beginComputePass(stamps ? { timestampWrites: stamps } : undefined);
    p.setPipeline(marches[march]); p.setBindGroup(0, d.createBindGroup({ layout: shotL, entries: [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: to } }] })); p.setBindGroup(1, forMarch.bind);
    p.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8)); p.end(); return e;
  }
  return { device: d, adapter: ad, timing, load, axes, target, shoot, read, U };
}
