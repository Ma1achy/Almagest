// Counts what the rays of the dust march do. Works on the finished text of the march's shader, so nothing in the engine is changed. Never for times.
export const KINDS = ['marched steps', 'closed columns', 'cloud hits', 'gap steps', 'spans', 'tables', 'node whole', 'node field', 'prim whole', 'prim field', 'systems', 'peak', 'tex t_gas', 'tex t_eye_light', 'tex t_froxel', 'tex t_star', 'tex t_star_layers', 'tex t_c1', 'tex t_gamer_lut', 'tex t_tiles', 'tex other',
  'noise', 'locate calls', 'tree up', 'tree down', 'root starts', 'enter calls', 'prims in vt_prims_march', 'prims in gk_begin', 'prims in hii_begin', 'prims elsewhere', 'star field', 'regions in hii_step', 'other buffers', 'depth cut'];
export const PHASES = ['walk', 'span', 'step', 'column', 'gap'], TILES = 400, STRIDE = 37, CAP = 1600, WORDS = KINDS.length * PHASES.length, LOGS = 2, LOG_WORDS = 8, HEAD = 512;
// after the counters: HEAD totals (tail, froxel), then per ray WORDS + 4 of the march, the same of the sorting, then the logs
export const RAY = WORDS + 4, OUT = HEAD + TILES * 32 * RAY * 2 + TILES * LOGS * CAP * LOG_WORDS;
export function instrument(code, C) {
  const { KINDS, PHASES, TILES, STRIDE, CAP, WORDS, LOGS, LOG_WORDS, HEAD, RAY } = C, K = n => { const i = KINDS.indexOf(n); if (i < 0) throw Error(n); return i; }, N = KINDS.length;
  const need = (c, a, b, all) => { if (!c.includes(a)) throw Error(`count: '${a.slice(0, 70)}' is not in the shader`); return all ? c.replaceAll(a, b) : c.replace(a, b); };
  const inside = (c, name, f) => { const a = c.search(new RegExp(`(^|\\n)fn ${name}\\(`)); if (a < 0) throw Error(`count: no ${name}`); const b = c.indexOf('\n}', a) + 3; return c.slice(0, a) + f(c.slice(a, b)) + c.slice(b); };
  const add = (n, by = '1u') => `rc[rc_ph * ${N}u + ${K(n)}u] += ${by};`;
  // every read of a buffer or a texture
  const owner = i => { const m = [...code.slice(0, i).matchAll(/(?:^|\n)fn (\w+)\(/g)]; return m.length ? m[m.length - 1][1] : ''; };
  const close = (s, i, o, e) => { let d = 0; for (; i < s.length; i++) { if (s[i] === o) d++; else if (s[i] === e && --d === 0) return i; } throw Error('count: bracket'); };
  const ins = []; // [position, text]
  for (const [name, whole, field] of [['vt_tables', 'tables', 'tables'], ['vt_nodes', 'node whole', 'node field'], ['vt_prims_buf', '*', 'prim field'], ['vt_systems', 'systems', 'systems'], ['peak', 'peak', 'peak'], ['cluster_sed', 'other buffers', 'other buffers'], ['vt_ssp', 'other buffers', 'other buffers']])
    for (const m of code.matchAll(new RegExp(`\\b${name}\\[`, 'g'))) {
      const ls = code.lastIndexOf('\n', m.index), line = code.slice(ls, m.index); if (line.includes('//')) continue;
      const a = m.index + name.length, b = close(code, a, '[', ']'); let k = code[b + 1] === '.' ? field : whole;
      if (k === '*') { const f = owner(m.index); k = ['vt_prims_march', 'gk_begin', 'hii_begin'].includes(f) ? `prims in ${f}` : 'prims elsewhere'; }
      ins.push([a + 1, `rcI(${K(k)}u, `, 0], [b, ')', 1]);
    }
  for (const m of code.matchAll(/\btextureSampleLevel\((\w+)/g)) { const b = close(code, m.index + 18, '(', ')'), k = `tex ${m[1]}`; if (code.slice(code.lastIndexOf('\n', m.index), m.index).includes('//')) continue; ins.push([m.index, `rcT(${K(KINDS.includes(k) ? k : 'tex other')}u, `, 0], [b + 1, ')', 1]); }
  ins.sort((x, y) => y[0] - x[0]); for (const [at, t] of ins) code = code.slice(0, at) + t + code.slice(at);
  code = need(code, 'fn vt_node_level(', `var<private> rc: array<u32, ${WORDS}>;
var<private> rc_ph: u32 = 0u;
var<private> rc_n: u32 = 0u;
var<private> rc_log: u32 = 0u; // first word of this ray's log + 1; 0: none
var<private> rc_why: u32 = 0u;
var<private> rc_lev: u32 = 0u;
var<private> rc_was: vec3u;
var<private> rc_k: u32 = 0u;
fn rcI(k: u32, i: u32) -> u32 { rc[rc_ph * ${N}u + k] += 1u; return i; }
fn rcT(k: u32, v: vec4f) -> vec4f { rc[rc_ph * ${N}u + k] += 1u; return v; }
fn rc_put(kind: u32, a: f32, b: f32, dtau: f32, e: f32, tr: f32, lum: f32) {
  if (rc_log == 0u || rc_n >= ${CAP}u) { return; }
  var now = vec3u(0u);
  for (var p = 0u; p < ${PHASES.length}u; p++) { now += vec3u(rc[p * ${N}u + ${K('noise')}u], rc[p * ${N}u + ${K('tables')}u], rc[p * ${N}u + ${K('tex t_gas')}u] + rc[p * ${N}u + ${K('tex t_star')}u] + rc[p * ${N}u + ${K('tex t_star_layers')}u] + rc[p * ${N}u + ${K('tex t_eye_light')}u] + rc[p * ${N}u + ${K('tex t_froxel')}u] + rc[p * ${N}u + ${K('tex t_c1')}u] + rc[p * ${N}u + ${K('tex t_gamer_lut')}u]); }
  let d = now - rc_was; rc_was = now;
  let o = rc_log - 1u + rc_n * ${LOG_WORDS}u; rc_n += 1u;
  vt_stats.rc_out[o] = kind | (rc_why << 4u) | (min(d.x, 255u) << 8u) | (min(d.z, 255u) << 16u) | (min(rc_lev, 255u) << 24u);
  vt_stats.rc_out[o + 1u] = bitcast<u32>(a); vt_stats.rc_out[o + 2u] = bitcast<u32>(b); vt_stats.rc_out[o + 3u] = bitcast<u32>(dtau); vt_stats.rc_out[o + 4u] = bitcast<u32>(e);
  vt_stats.rc_out[o + 5u] = bitcast<u32>(tr); vt_stats.rc_out[o + 6u] = bitcast<u32>(lum); vt_stats.rc_out[o + 7u] = d.y;
}
fn vt_node_level(`);
  code = need(code, /  steps: atomic<u32>,.*\n/.exec(code)[0], `  steps: atomic<u32>,\n  rc_total: array<atomic<u32>, ${HEAD}>,\n  rc_out: array<u32>,\n`);
  code = inside(code, 'gamer_noise', f => need(f, '{\n', `{\n  ${add('noise')}\n`));
  code = inside(code, 'vt_locate', f => { f = need(f, 'var n = start;', `var n = start; ${add('locate calls')}`); f = need(f, 'let up = vt_node_parent(node);', `let up = vt_node_parent(node); ${add('tree up')}`); f = need(f, 'if (n == VT_NONE) { n = vt_root_node(sys, p); }', `if (n == VT_NONE) { ${add('root starts')} n = vt_root_node(sys, p); }`); return need(f, 'let half =', `${add('tree down')} let half =`); });
  code = inside(code, 'vt_enter', f => need(f, '{\n', `{\n  ${add('enter calls')}\n`));
  code = inside(code, 'star_local', f => need(f, '{\n', `{\n  ${add('star field')}\n`));
  if (/\nfn hii_step\(/.test(code)) code = inside(code, 'hii_step', f => f.includes('if (t1 <= t0) { continue; }') ? need(f, 'if (t1 <= t0) { continue; }', `if (t1 <= t0) { continue; } ${add('regions in hii_step')}`) : f);
  // stretches of starlight alone
  for (const [f0, m] of [['star_gap', 'gap_trans'], ['ks_star_gap_outer', 'atten']]) code = inside(code, f0, f => {
    f = need(f, 'if (end <= begin) { return l_zero(); }', 'if (end <= begin) { return l_zero(); }\n  let rc_back = rc_ph; rc_ph = 4u;');
    f = need(f, 'let add = star_emis(', `${add('gap steps')} let add = star_emis(`);
    f = need(f, `dv_moment(l_mul(add, ${m}), tm);`, `dv_moment(l_mul(add, ${m}), tm); rc_put(4u, t, t + dt, 0.0, dv_lum(l_show(l_mul(add, ${m}))), exp(-occ_k * tau), dv_lum(l_show(${m})));`);
    if (f.includes('dv_moment(l_mul(add2, atten), t2);')) f = need(f, 'dv_moment(l_mul(add2, atten), t2);', `dv_moment(l_mul(add2, atten), t2); ${add('gap steps', '2u')} rc_put(4u, t, t1, 0.0, dv_lum(l_show(l_mul(add1, atten))), exp(-occ_k * tau), dv_lum(l_show(atten))); rc_put(4u, t1, t + dt_macro, 0.0, dv_lum(l_show(l_mul(add2, atten))), exp(-occ_k * tau), dv_lum(l_show(atten)));`);
    return need(f, `return l_mul(j, ${m});`, `rc_ph = rc_back;\n  return l_mul(j, ${m});`); });
  // all light and dust goes through ks_interval: the light as it adds to the picture
  code = inside(code, 'ks_interval', f => { f = need(f, 'let k_ext = l_ext();', `let k_ext = l_ext(); let rc_e0 = dv_lum(l_show(m_emis)); let rc_t0 = m_tau; let rc_l0 = dv_lum(l_show(m_trans)); let rc_kind = select(select(1u, 2u, rc_ph == 3u), 3u, a == b); if (rc_kind == 3u) { ${add('cloud hits')} }`);
    const put = 'rc_put(rc_kind, a, b, dtau, dv_lum(l_show(m_emis)) - rc_e0, exp(-occ_k * rc_t0), rc_l0);';
    f = need(f, '    return;\n', `    ${put}\n    return;\n`); return need(f, '  let next = m_tau + dtau;', `  ${put}\n  let next = m_tau + dtau;`); });
  code = need(code, 'struct KsGeom {', `fn rc_tile(g: vec2u) -> u32 { return (g.y / 2u) * ((band.w + 15u) / 16u) + g.x / 16u; }
fn rc_pick(g: vec2u) -> bool { let t = rc_tile(g); return t % ${STRIDE}u == 5u && t / ${STRIDE}u < ${TILES}u; }
fn rc_open(g: vec2u, li: u32, kernel: u32) { rc_k = kernel; if (!rc_pick(g)) { return; } if (li == 4u || li == 27u) { rc_log = ${HEAD}u * 0u + ${TILES * 32 * RAY * 2}u + ((rc_tile(g) / ${STRIDE}u) * ${LOGS}u + select(0u, 1u, li == 27u)) * ${CAP * LOG_WORDS}u + 1u; } }
fn rc_dump(g: vec2u, half: u32, extra: vec4u) { if (!rc_pick(g)) { return; } let o = ${RAY}u * (half * ${TILES * 32}u + (rc_tile(g) / ${STRIDE}u) * 32u + (g.y % 2u) * 16u + g.x % 16u); for (var i = 0u; i < ${WORDS}u; i++) { vt_stats.rc_out[o + i] = rc[i]; } for (var i = 0u; i < 4u; i++) { vt_stats.rc_out[o + ${WORDS}u + i] = extra[i]; } }
struct KsGeom {`);
  code = inside(code, 'ks_write_output', f => need(f, '{\n', `{\n  let rc_dark = exp(-g.k_term * m_tau);\n`).replace(/\n\}/, '\n  rc_dump(gid, 0u, vec4u(rc_k, steps, rc_n, bitcast<u32>(rc_dark)));\n}'));
  // Only the picked tiles are marched.
  code = inside(code, 'ks_classify', f => { f = need(f, 'gid.x < dims.x && gid.y < dims.y;', 'gid.x < dims.x && gid.y < dims.y && rc_pick(gid);'); return need(f, 'ks_wg_cls[li] = ', 'rc_dump(gid, 1u, vec4u(cls, n_hit, 0u, 0u));\n  ks_wg_cls[li] = '); });
  ['ks_light', 'ks_dense1', 'ks_denseN', 'ks_prim'].forEach((k, i) => { code = inside(code, k, f => {
    f = need(f, 'if (clips[0].cfg.y <= 0.5', `rc_open(gid, li, ${i + 1}u);\n  if (clips[0].cfg.y <= 0.5`);
    if (k === 'ks_dense1') f = need(f, 'let tq = t_cur + vt_nudge(t_cur, reach);', 'rc_ph = 0u; let tq = t_cur + vt_nudge(t_cur, reach);'); else f = need(f, 'let span = vt_walk(&cur, &way);', 'rc_ph = 0u; let span = vt_walk(&cur, &way);');
    f = k === 'ks_dense1' ? need(f, 'let page = vt_nodes[', `rc_ph = 1u; rc_lev = u32(max(vt_node_level(vt_nodes[c_node]) - vt_systems[sys].root_lo.w, 0)); ${add('spans')} let page = vt_nodes[`) : need(f, 'm_enter(span.sys[0]);', `rc_ph = 1u; rc_lev = u32(max(vt_node_level(vt_nodes[span.node[0]]) - vt_systems[span.sys[0]].root_lo.w, 0)); ${add('spans')} m_enter(span.sys[0]);`);
    if (k === 'ks_light') { f = need(f, 'steps += n0;', `rc_ph = 3u; ${add('closed columns', 'n0')} steps += n0;`); return need(f, 'steps += 1u;', `rc_ph = 3u; ${add('closed columns')} steps += 1u;`); }
    const p = f.split('steps += 1u;'); if (p.length !== 3) throw Error(`count: ${k} has ${p.length - 1} counted places`);
    f = `${p[0]}rc_ph = 3u; ${add('closed columns')} steps += 1u;${p[1]}rc_ph = 2u; ${add('marched steps')} steps += 1u;${p[2]}`;
    const step = 'fp * inv_dlen) * u_acc.cfg.y;', near = k === 'ks_prim' ? 'min(vert, near_t)' : 'vert';
    return need(f, step, `${step}\n${' '.repeat(6)}rc_why = select(select(select(3u, 2u, ${near} < vert), 1u, along * inv_dlen <= ${near}), 0u, step_t <= fp * inv_dlen * u_acc.cfg.y * 1.0001);`); }); });
  const dump = at => `for (var rc_i = 0u; rc_i < ${WORDS}u; rc_i++) { if (rc[rc_i] > 0u) { atomicAdd(&vt_stats.rc_total[${at}u + rc_i], rc[rc_i]); } } atomicAdd(&vt_stats.rc_total[${at + WORDS}u], 1u);`;
  code = inside(code, 'ks_tail', f => f.replace(/\n\}/, `\n  ${dump(0)}\n}`));
  code = inside(code, 'region_froxel', f => f.replace(/\n\}/, `\n  ${dump(256)}\n}`));
  return code;
}
