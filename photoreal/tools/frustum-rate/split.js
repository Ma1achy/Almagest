// What the part of the march nearer than args.near kpc is spent on, every ray kept, for the plain march and the dust walk side by side.
// Kernels are rebuilt here with one piece taken out (or done twice), so both marches and all pieces share one page, scene and clock.
// args: view, near (list; the pieces are timed at the last), kernels (those that matter in this view), reps, build (stop after compiling).
const swap = (s, a, b) => { const x = s.replaceAll(a, b); if (x === s) throw Error('missing: ' + a); return x }
const fnBody = (name, body) => s => { const x = s.replace(new RegExp('(\\nfn ' + name + '\\([^{]*\\{)'), (_, h) => h + '\n  ' + body); if (x === s) throw Error('missing fn ' + name); return x }
const NEVER = 'vt_frame.pix.y < 0.0' // false at run time, unknown to the compiler
const pieces = {
  all: s => s,
  noise: fnBody('ks_noise', 'return 0.0;'), // the dust's fractal texture
  starlight: fnBody('star_emis', 'return vec3f(1e-3);'),
  froxel: fnBody('dv_froxel', 'return vec3f(1e-3);'), // light falling on dust, read from the froxel
  clouds: s => swap(s, 'vt_prims_march(span, ray, &mhits);', `mhits.n = 0u; mhits.glows = 0u; if (${NEVER}) { vt_prims_march(span, ray, &mhits); }`),
  pages: fnBody('vt_atlas', 'if (i == 1u) { return vec4f(0.0); }'), // halo dust pages
  gas_coarse: s => swap(s, 'return textureSampleLevel(t_gas, s_gas, vec2f(u, v), i32(layer), lod);', 'return textureSampleLevel(t_gas, s_gas, vec2f(u, v), i32(layer), max(lod, 5.0));'), // the disc's maps from a small mip: what their misses cost
  gas_twice: s => swap(s, 'return textureSampleLevel(t_gas, s_gas, vec2f(u, v), i32(layer), lod);', 'return textureSampleLevel(t_gas, s_gas, vec2f(u, v), i32(layer), lod) + 1e-30 * textureSampleLevel(t_gas, s_gas, vec2f(v, u), i32(layer), lod);'),
  no_steps: s => swap(s, 'while (t < t_end) {', `while (t < t_end && ${NEVER}) {`), // finding the pages, clouds and tile set-up
}
const K = d.ksPipes, pl = dev.createPipelineLayout({ bindGroupLayouts: [d.marchLayout, d.vt.layout, d.ksBandLayout] })
const entry = { light: 'ks_light', dense1: 'ks_dense1', denseN: 'ks_denseN', prim: 'ks_prim' }, want = args.kernels ?? ['prim'], sets = {}, code0 = d.marchCode
const walkOff = s => swap(s, 'const KS_WALK: bool = true;', 'const KS_WALK: bool = false;')
const t0 = performance.now()
for (const [mode, base] of [['plain', walkOff(code0)], ['walk', code0]]) await Promise.all(Object.entries(pieces).map(async ([name, f]) => {
  const module = dev.createShaderModule({ code: f(base) }), set = { ...K }
  for (const m of (await module.getCompilationInfo()).messages) if (m.type === 'error') throw Error(mode + ' ' + name + ': ' + m.lineNum + ' ' + m.message)
  for (const k of name === 'all' ? Object.keys(entry) : want) set[k] = await dev.createComputePipelineAsync({ layout: pl, compute: { module, entryPoint: entry[k] } })
  sets[mode + ' ' + name] = set
}))
check(); log(args.view, 'compiled', Object.keys(sets).length, 'sets in', ((performance.now() - t0) / 1000).toFixed(0), 's'); if (args.build) return { sets: Object.keys(sets) }
const pose = poseAt(0), qs = dev.createQuerySet({ type: 'timestamp', count: 2 }), qb = dev.createBuffer({ size: 16, usage: 0x200 | 4 }), qr = dev.createBuffer({ size: 16, usage: 9 })
async function march(set, near) { // near 0: the whole ray. Else the first layer alone, on every ray
  setAcc(0, jitter(0), 1, .12, 1); d.farRays = near ? { cuts: [near], whole: true } : { cuts: [] }
  const r = near ? d.rates() : null, L = r?.layers, C = r?.compose; if (r) { r.layers = L.slice(0, 1); r.compose = [] }
  d.ksPipes = set; d.froxelDirty = false; d.ensureBands(1); d.timedFrame = d.lastFrame = 0
  const e = dev.createCommandEncoder(); d.encodeUnits(e, [[0, 0]], { querySet: qs, beginningOfPassWriteIndex: 0, endOfPassWriteIndex: 1 })
  d.ksPipes = K; if (r) { r.layers = L; r.compose = C }
  e.resolveQuerySet(qs, 0, 2, qb, 0); e.copyBufferToBuffer(qb, 0, qr, 0, 16); q.submit([e.finish()])
  await qr.mapAsync(1); const t = new BigUint64Array(qr.getMappedRange().slice(0)); qr.unmap(); check(); return Number(t[1] - t[0]) / 1e6
}
d.farRays = { cuts: [] }; await settle(pose); await production(pose, 1); await meter(pose); await settle(pose, true)
const near = args.near ?? [.1, .3, 1], R = near.at(-1), arms = {}
for (const m of ['plain', 'walk']) { arms[m + ' whole'] = [sets[m + ' all'], 0]; for (const n of near) arms[`${m} ${n} kpc`] = [sets[m + ' all'], n]; for (const p in pieces) if (p !== 'all') arms[`${m} ${R} kpc, ${p}`] = [sets[m + ' ' + p], R] }
const L = Object.entries(arms).sort((a, b) => a[1][1] - b[1][1]), ms = {} // by distance: a new distance makes new planes
for (const [, a] of L) await march(...a)
for (let i = 0; i < (args.reps ?? 8); i++) for (const [n, a] of i % 2 ? [...L].reverse() : L) { if (a[1]) await march(...[sets['walk no_steps'], a[1]]); (ms[n] ??= []).push(await march(...a)) }
const med = Object.fromEntries(Object.entries(ms).map(([n, x]) => { const y = [...x].sort((a, b) => a - b); return [n, (y[(y.length - 1) >> 1] + y[y.length >> 1]) / 2] }))
for (const n in arms) log(args.view, n, med[n].toFixed(1), 'ms')
// The march's steps are the same in both orders; the light kept per ray says whether a piece's removal changed them much.
d.farRays = { cuts: [] }; restore(); return { ms, med }
