import source from './shaders/march/heat.wgsl?raw';
import { EVENT_WORDS, HEADER_WORDS, RAY, RAY_WORDS } from './ray-record';

type Change = (code: string) => string;

function put(code: string, from: string, to: string, count = 1) {
  const parts = code.split(from);
  if (parts.length !== count + 1) throw Error(`Update the march view at "${from}" (expected ${count}, found ${parts.length - 1})`);
  return parts.join(to);
}

function inside(name: string, change: Change): Change {
  return code => {
    const start = code.indexOf(`fn ${name}(`);
    const a = code.indexOf('{', start) + 1, b = code.indexOf('\n}', a);
    if (start < 0 || a <= 0 || b < 0) throw Error(`Update the march view for ${name}`);
    return code.slice(0, a) + change(code.slice(a, b)) + code.slice(b);
  };
}

const samples = (count: number): Change => code => put(code,
  'if ((vt_frame.epoch.w & VT_FLAG_COUNT) != 0u) { atomicAdd(&vt_stats.samples, 1u); }',
  'heat.samples += 1u;', count);

const walk: Change = code => {
  const skip = 'if (span.n == 0u || (all_empty && !see_empty))';
  code = put(code, skip, `if (span.n > 0u) {
      heat_open(span.t0, span.t1);
      for (var j = 0u; j < span.n; j++) { heat_cell(span.sys[j], span.node[j]); }
    }
    ${skip}`);
  return put(code, 'atomicAdd(&vt_stats.walk_cut, 1u);', 'heat.stop = select(4u, 5u, (*w).idle >= VT_MAX_IDLE);');
};

const classify = inside('ks_classify', code => put(code, 'ks_wg_cls[li] = ks_pixel_bits(cls, n_hit);', `
  if (valid) {
    let at = heat_index(gid);
    vt_stats.heat[at + HEAT_requested] = cls;
    vt_stats.heat[at + HEAT_systems] = n_hit;
    vt_stats.heat[at + HEAT_cause] = heat.cause;
    vt_stats.heat[at + HEAT_causeSlot] = heat.slot;
    if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { vt_stats.heat[at + HEAT_stop] = 7u; }
    else if (ks_hidden(gid)) { vt_stats.heat[at + HEAT_stop] = 6u; }
  }
  ks_wg_cls[li] = ks_pixel_bits(cls, n_hit);`));

const pixel = (name: string, kernel: number) => inside(name, code => {
  const aim = 'let g = ks_ray_geom(gid);';
  code = put(code, aim, `vt_stats.heat[heat_index(gid) + HEAT_kernel] = ${kernel}u;
  ${aim}
  heat_begin(gid, g);`);
  if (name === 'ks_dense1') {
    code = put(code, 'atomicAdd(&vt_stats.single_cut, 1u);', 'heat.stop = 4u;');
    code = put(code, 'let page = vt_nodes[c_node];', 'heat_open(s_t0, s_t1); heat_cell(sys, c_node); let page = vt_nodes[c_node];');
  }
  const thin = name === 'ks_dense1' ? 's_t1' : 'span.t1';
  const thick = 'let dt = select(part, max(t_step - t, 0.0), reads == 0u);';
  if (name !== 'ks_light') code = put(code, thick, thick + ' heat_step(t + dt);');
  const step = 'steps += 1u;';
  if (code.split(step).length !== (name === 'ks_light' ? 2 : 3)) throw Error(`Check both step counts in ${name}`);
  code = code.replace(step, step + ` heat_step(${thin});`);
  const gap = 'if (m_cursor < m_far && g.k_term * m_tau <= g.term_tau) {';
  return put(code, gap, `heat_close();
  ${gap}
    if (steps < DV_MAX_STEPS && heat.stop == 0u) { heat.end = max(heat.end, m_far); }`);
});

const mark = 'heat.cause = kind; heat.slot = pr.x + i; ';
export const heatShaders: Record<string, Change> = {
  'engine/volume/shaders/vt-traverse.wgsl': code => put(code, 'steps: atomic<u32>,', 'steps: atomic<u32>, heat: array<u32>,'),
  'engine/volume/shaders/sample/dense.wgsl': code => ['vt_sample_dense1', 'vt_sample_dense', 'vt_sample_march']
    .reduce((s, name, i) => inside(name, samples(i ? 1 : 2))(s), code),
  'engine/volume/shaders/sample/sample.wgsl': inside('vt_sample_page', samples(1)),
  'engine/volume/shaders/sample/cursor.wgsl': walk,
  'engine/volume/shaders/sample/screens.wgsl': inside('screens_begin', c => put(c, 'let at = listed.x + i;',
    'let at = listed.x + i; heat_read(sys, at, vt_prims_buf[at].kind_flags & 0xFFu);')),
  'engine/volume/shaders/sample/glow.wgsl': inside('vt_prims_march', c => put(c, 'let kind = q.kind_flags & 0xFFu;',
    'let kind = q.kind_flags & 0xFFu; heat_read(sys, pr.x + i, kind);')),
  'engine/volume/shaders/march/tiles.wgsl': code => {
    const empty = inside('ks_write_empty', () => '');
    const finish = inside('ks_write_output', () => ' heat_finish(gid, steps, g);');
    return inside('ks_interval', body => ' heat_interval(a, b, dtau, add);' + body)(empty(finish(code)));
  },
  'engine/volume/shaders/march/asks.wgsl': inside('ks_node_asks', code => {
    const screens = 'asks = KS_ASKS_SCREENS;';
    const prim = 'return KS_ASKS_PRIM;';
    if (!code.includes(prim)) throw Error('Update the prim test for the march view');
    return put(code, screens, mark + screens, 2).replaceAll(prim, mark + prim);
  }),
  'engine/volume/shaders/march/tail.wgsl': code => put(code, 'band.x + min(2u * row + rows, band.y - 1u)', 'vt_stats.heat[8]'),
  'engine/volume/shaders/march/classify.wgsl': classify,
  'engine/volume/shaders/march/subspans.wgsl': inside('ks_emit_block', body => ' heat_step(tb);' + body),
  'engine/volume/shaders/march/starlit.wgsl': pixel('ks_light', 1),
  'engine/volume/shaders/march/dense.wgsl': code => pixel('ks_denseN', 3)(pixel('ks_dense1', 2)(code)),
  'engine/volume/shaders/march/prim.wgsl': pixel('ks_prim', 4),
};

export function heatCode(march: string) {
  const layout = { ...RAY, HEADER: HEADER_WORDS, WORDS: RAY_WORDS, EVENT: EVENT_WORDS };
  const constants = Object.entries(layout).map(([key, value]) => `const HEAT_${key} = ${value}u;`).join('\n');
  return Object.values(heatShaders).reduce((code, change) => change(code), march) + '\n' + constants + '\n' + source;
}
