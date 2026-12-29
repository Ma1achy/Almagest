// A build of its own that writes down what every ray of the dust march did (ray-cost.mjs). As heat-hook.mjs, in more words: the counts
// lie behind the march's own counters, no binding is added, and nothing of such a build is ever timed.
import { readFileSync } from 'node:fs';
export const ACROSS = 400, DOWN = 256;
/** Where along the ray, by the distance from the eye in kpc: each word is counted apart for each stretch. */
export const TO_KPC = [.09, 1, 5], PLACES = TO_KPC.length + 1;
/** The words of a ray, in order; kernel and longest list count for the whole ray. A step is limited by the first of its own rules that is shortest. */
export const WORDS = ['kernel', 'steps', 'dust reads', 'spans', 'list entries', 'longest list', 'steps in regions', 'steps in the stored sum', 'crafted reads', 'crafted capsules', 'small bodies', 'glow terms', 'starlight steps',
  'by the pixel', 'by the grid', 'by the sheet or cloud', 'by a region', 'by a crafted piece', 'by a region\'s edge', 'by a cell',
  'noise eddies', 'gas map reads', 'starlight reads'];
const at = n => { const i = WORDS.indexOf(n); if (i < 0) throw Error(n); return i; }, slot = n => `rc[${PLACES * at(n)}u + rc_b]`, add = (n, by = '1u') => `${slot(n)} += ${by};`;
export function put(code, from, to, all = false) { if (!code.includes(from)) throw Error(`ray cost: '${from.slice(0, 60)}' is not in the shader any more`); return all ? code.replaceAll(from, to) : code.replace(from, to); }
const after = (code, from, more, all) => put(code, from, from + '\n' + more, all);
/** Only in the body of one function. */
function inside(code, name, change) { const a = code.indexOf(`\nfn ${name}(`); if (a < 0) throw Error(`ray cost: no function ${name}`); const b = code.indexOf('\n}\n', a) + 3; return code.slice(0, a) + change(code.slice(a, b)) + code.slice(b); }
const why = near => `  if (reads == 0u) {
        if (step_t <= fp * inv_dlen * u_acc.cfg.y) { ${add('by the pixel')} }
        else if (along * inv_dlen <= min(vert, ${near})) { ${add('by the grid')} }
        else if (vert <= ${near}) { ${add('by the sheet or cloud')} }
        else if (rc_crafted) { ${add('by a crafted piece')} } else { ${add('by a region')} }
      }`;
export const rayShaders = {
  'volume/vt-traverse.wgsl': c => put(put(c, /  steps: atomic<u32>,.*\n/.exec(c)[0], '  steps: atomic<u32>,\n  heat: array<atomic<u32>>,\n'), 'struct VtStats {', `var<private> rc: array<u32, ${PLACES * WORDS.length}>;
var<private> rc_b: u32 = 0u;
var<private> rc_crafted: bool = false;
var<private> rc_len: f32 = 1.0;
var<private> rc_shift: f32 = 0.0;
fn rc_at(t: f32) {
  let kpc = (t + rc_shift) * rc_len * vt_local_per_world(0u) * vt_systems[0].aabb_hi.w;
  rc_b = ${TO_KPC.map(k => `u32(kpc >= ${k})`).join(' + ')};
}
struct VtStats {`),
  'volume/vt-sample.wgsl': c => {
    c = put(c, 'atomicAdd(&vt_stats.samples, 1u);', `atomicAdd(&vt_stats.samples, 1u); ${add('dust reads')}`, true);
    c = put(c, 'atomicAdd(&vt_stats.spans, 1u);', `atomicAdd(&vt_stats.spans, 1u); rc_at(span.t0); ${add('spans')}`);
    c = put(c, 'sum += w * ak * gamer_eddy(4u', `${add('noise eddies')} sum += w * ak * gamer_eddy(4u`);
    c = put(c, 'let map = vt_gas_sample(2u * info.x, u, v, lod);', `${add('gas map reads', '2u')} let map = vt_gas_sample(2u * info.x, u, v, lod);`, true);
    return inside(c, 'vt_prims_march', f => after(f, 'if (pr.y == 0u) { continue; }', `    ${add('list entries', 'pr.y')} ${slot('longest list')} = max(${slot('longest list')}, pr.y);`));
  },
  'volume/gather.wgsl': c => inside(c, 'gk_begin', f => after(f, 'if (pr.y == 0u) { return; }', `  ${add('list entries', 'pr.y')}`)),
  'volume/hii-march.wgsl': c => {
    c = inside(c, 'hii_begin', f => after(f, 'if (pr.y == 0u) { continue; }', `    ${add('list entries', 'pr.y')}`));
    c = inside(c, 'hii_step', f => after(f, 'if (t1 <= t0) { continue; }', `    ${add('steps in regions')}`));
    const best = 'best = min(best, wait + near * (0.7 + 0.6 * ray.jitter) / (*h).scale);';
    return inside(c, 'hii_limit', f => after(put(f, 'var best = 1e30;', 'var best = 1e30;\n  rc_crafted = false;'), best, '    if (best >= wait + near * (0.7 + 0.6 * ray.jitter) / (*h).scale) { rc_crafted = near >= crf_limit(i, p, px); }'));
  },
  'volume/hii-sum.wgsl': c => inside(c, 'hs_step', f => put(f, '{\n', `{\n  ${add('steps in the stored sum')}\n`)),
  'dust-field.wgsl': c => put(c, 'sum += w * ak * gamer_eddy(k,', 'NOISE_COUNT sum += w * ak * gamer_eddy(k,'),
  'volume/crafted-gas.wgsl': c => put(put(c, 'let place = vt_tables[row + 1u];', `CRF_COUNT_A\n    let place = vt_tables[row + 1u];`), 'for (var i = 0u; i < u32(form.w); i++) {', 'CRF_COUNT_B\n    for (var i = 0u; i < u32(form.w); i++) {'),
  'volume/crafted-march.wgsl': c => inside(c, 'crf_small', f => put(f, 'let dt = (z - a) / 32.0;', `${add('small bodies')}\n  let dt = (z - a) / 32.0;`)),
  'dust-volume-march.wgsl': c => {
    c = put(c, 'fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {\n', `fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u && gid.x < ${ACROSS}u && gid.y < ${DOWN}u) {
    let k = ${PLACES * WORDS.length}u * (gid.y * ${ACROSS}u + gid.x);
    for (var w = 0u; w < ${PLACES * WORDS.length}u; w++) { atomicStore(&vt_stats.heat[k + w], rc[w]); }
  }\n`);
    c = inside(c, 'ks_ray_geom', f => put(f, 'let g = ks_ray_geom_basic(gid);', 'let g = ks_ray_geom_basic(gid);\n  rc_len = g.d_len; rc_shift = obs.screen_cfg.z;'));
    c = inside(c, 'star_local', f => put(f, '{\n', `{\n  ${add('starlight reads')}\n`));
    for (const [k, at, n] of [['ks_light', 'span.t0', '1u'], ['ks_dense1', 's_t0', '1u'], ['ks_denseN', 'span.t0', '1u'], ['ks_prim', 'span.t0', '1u']]) c = inside(c, k, f => {
      const parts = f.split('steps += 1u;'); if (k !== 'ks_light' && parts.length !== 3) throw Error(`ray cost: ${k} has ${parts.length - 1} places that count a step`);
      f = parts.slice(1).reduce((s, p, i) => `${s}steps += 1u; rc_at(${i === 0 ? at : 't'}); ${add('steps')}${p}`, parts[0]);
      return k === 'ks_light' ? put(f, 'steps += n0;', `steps += n0; rc_at(span.t0); ${add('steps', 'n0')}`) : f; });
    c = inside(c, 'ks_dense1', f => put(f, 'atomicAdd(&vt_stats.spans, 1u);', `atomicAdd(&vt_stats.spans, 1u); rc_at(s_t0); ${add('spans')}`));
    for (const [i, k] of ['ks_light', 'ks_dense1', 'ks_denseN', 'ks_prim'].entries()) c = inside(c, k, f => put(f, 'let gid = ks_tile_gid(', `rc[0] = ${i + 1}u;\n  let gid = ks_tile_gid(`));
    for (const k of ['ks_dense1', 'ks_denseN']) c = inside(c, k, f => after(f, 'let step_t = max(min(along * inv_dlen, vert), fp * inv_dlen) * u_acc.cfg.y;', '    ' + why('1e30')));
    c = inside(c, 'ks_prim', f => {
      f = after(f, 'let step_t = max(min(along * inv_dlen, min(vert, near_t)), fp * inv_dlen) * u_acc.cfg.y;', '    ' + why('near_t'));
      f = after(f, 'let whole = min(min(plan, t_end - t), select(1e30, gap, apart));', `        if (whole < plan) { if (apart && gap <= t_end - t) { ${add("by a region's edge")} } else { ${add('by a cell')} } }`);
      return f; });
    c = inside(c, 'm_glow', f => put(f, 'var j = l_zero();', `var j = l_zero();\n  ${add('glow terms', '(*hits).glows + (*hits).nebs')}`));
    for (const f0 of ['star_gap', 'ks_star_gap_outer']) c = inside(c, f0, f => put(f, 'i < DV_MAX_GAP && t < end; i++) {', `i < DV_MAX_GAP && t < end; i++) {\n    rc_at(t); ${add('starlight steps')}`));
    return c;
  },
};
// crafted-gas.wgsl and dust-field.wgsl are also part of makers that have no such counters: only the march's copy counts.
const marks = { NOISE_COUNT: add('noise eddies'), CRF_COUNT_A: add('crafted reads'), CRF_COUNT_B: add('crafted capsules', 'u32(form.w)') };
/** In the page: the marks above become counts in modules that have the counters, and nothing elsewhere. */
export const pageHook = `(() => { const make = GPUDevice.prototype.createShaderModule, marks = ${JSON.stringify(marks)};
  GPUDevice.prototype.createShaderModule = function (d) { let { code } = d; for (const [m, to] of Object.entries(marks)) code = code.replaceAll(m, /var<private> rc:/.test(code) ? to : ''); return make.call(this, { ...d, code }); }; })();`;
export const rayHook = () => ({ name: 'ray-cost', enforce: 'pre',
  load(id) { const [file, query] = id.split('?'); if (query !== 'raw') return; const key = Object.keys(rayShaders).find(k => file.endsWith(`/shaders/photometric/${k}`)); if (key) return `export default ${JSON.stringify(rayShaders[key](readFileSync(file, 'utf8')))}`; },
  transform(code, id) { if (id.split('?')[0].endsWith('/photometric/volume/bindings.ts')) return { map: null, code: put(code, 'VT_STATS_BYTES = 48', `VT_STATS_BYTES = ${48 + 4 * PLACES * WORDS.length * ACROSS * DOWN}`) }; } });
