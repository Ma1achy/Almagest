// A build of its own for the heat view: the march also writes down, for every ray, its steps and its field reads. Counting costs
// time, so nothing of such a build is ever timed. No binding is added: the counts lie behind the march's own counters.
import { readFileSync } from 'node:fs';
/** Rays across and down that find room. */
export const ACROSS = 2048, DOWN = 1024;
const put = (code, from, to, all = false) => { if (!code.includes(from)) throw Error(`heat view: '${from.slice(0, 50)}' is not in the shader any more`); return all ? code.replaceAll(from, to) : code.replace(from, to); };
export const heatShaders = {
  'engine/volume/shaders/vt-traverse.wgsl': c => put(put(c, /  steps: atomic<u32>,.*\n/.exec(c)?.[0] ?? 'steps: atomic<u32>', '  steps: atomic<u32>,\n  heat: array<atomic<u32>>,\n'), 'struct VtStats {', 'var<private> vt_reads: u32 = 0u;\nstruct VtStats {'),
  ...Object.fromEntries(['dense', 'sample'].map(part => [`engine/volume/shaders/sample/${part}.wgsl`, c => put(c, 'atomicAdd(&vt_stats.samples, 1u);', 'atomicAdd(&vt_stats.samples, 1u); vt_reads += 1u;', true)])),
  'engine/volume/shaders/march/tiles.wgsl': c => put(c, 'fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {\n', `fn ks_write_output(gid: vec2<u32>, tile_wg: u32, li: u32, steps: u32, g: KsGeom) {
  if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u && gid.x < ${ACROSS}u && gid.y < ${DOWN}u) { let k = gid.y * ${ACROSS}u + gid.x; atomicAdd(&vt_stats.heat[k], steps); atomicAdd(&vt_stats.heat[k + ${ACROSS * DOWN}u], vt_reads); }\n`),
};
export const heatHook = () => ({ name: 'heat-view', enforce: 'pre',
  load(id) { const [file, query] = id.split('?'); if (query !== 'raw') return; const key = Object.keys(heatShaders).find(k => file.endsWith(`/src/${k}`)); if (key) return `export default ${JSON.stringify(heatShaders[key](readFileSync(file, 'utf8')))}`; },
  transform(code, id) { if (id.split('?')[0].endsWith('/engine/volume/bindings.ts')) return { map: null, code: put(code, 'VT_STATS_BYTES = 48', `VT_STATS_BYTES = ${48 + 8 * ACROSS * DOWN}`) }; } });
