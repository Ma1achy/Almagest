import { plainWgsl, withWgslCount, withWgslPart } from '../gpu/wgsl-modules';
import source from './shaders/march/heat.wgsl?raw';
import { EVENT_WORDS, HEADER_WORDS, RAY, RAY_WORDS } from './ray-record';

/** What the counting march says at the lines `#count NAME` of the march and its sampler. */
function makeCounts(slot: string): Record<string, string> {
  return {
    stats_room: 'heat: array<u32>,',
    span_met: `if (span.n > 0u) {
      heat_open(span.t0, span.t1);
      for (var j = 0u; j < span.n; j++) { heat_cell(span.sys[j], span.node[j]); }
    }`,
    screen_met: 'heat_read(sys, at, vt_prims_buf[at].kind_flags & 0xFFu);',
    prim_met: `heat_read(sys, ${slot}, kind);`,
    gather_met: `heat_read(sys, ${slot}, q.kind_flags & 0xFFu);`,
    front_met: `heat_read(sys, ${slot}, q.kind_flags & 0xFFu);`,
    interval: 'heat_interval(a, b, dtau, add);',
    whole_interval: 'heat_interval(a, b, dtau, add);',
    block: 'heat_step(tb);',
    ray_classed: `if (valid) {
    let at = heat_index(gid);
    vt_stats.heat[at + HEAT_requested] = cls;
    vt_stats.heat[at + HEAT_systems] = n_hit;
    vt_stats.heat[at + HEAT_cause] = heat.cause;
    vt_stats.heat[at + HEAT_causeSlot] = heat.slot;
    if (clips[0].cfg.y <= 0.5 || u32(clips[0].cfg.x) == 0u) { vt_stats.heat[at + HEAT_stop] = 7u; }
    else if (ks_hidden(gid)) { vt_stats.heat[at + HEAT_stop] = 6u; }
  }`,
    light_column: 'heat_step(span.t1);',
    dense1_column: 'heat_step(s_t1);',
    denseN_column: 'heat_step(span.t1);',
    prim_column: 'heat_step(span.t1);',
    whole_column: 'heat_step(tb);',
    dense1_cell: 'heat_open(s_t0, s_t1); heat_cell(sys, c_node);',
    dense1_read: 'heat_step(t + dt);',
    denseN_read: 'heat_step(t + dt);',
    prim_read: 'heat_step(t + dt);',
    whole_read: 'heat_step(t + dt);',
  };
}

const optionalCounts: Record<string, string> = {
  cone_met: 'heat_read(sys, slot, kind);',
  cl_block: 'heat_step(tb);',
};

type Change = (lines: string) => string;
const sampled: Change = () => 'heat.samples += 1u;\n';
const asked = 'heat.cause = kind; heat.slot = pr.x + i; ';
const aim = (kernel: number): Change => lines => `vt_stats.heat[heat_index(gid) + HEAT_kernel] = ${kernel}u;\n${lines}heat_begin(gid, g);\n`;
const rest: Change = lines => `heat_close();\n${lines}if (steps < DV_MAX_STEPS && heat.stop == 0u) { heat.end = max(heat.end, m_far); }\n`;
/** And what it does in place of the lines between `#part NAME` and `#end NAME`. */
const parts: Record<string, Change> = {
  dense1_sample_outside: sampled, dense1_sample: sampled, denseN_sample: sampled, prim_sample: sampled,
  page_sample: () => `vt_hint=vec3f(0,1,bound); ${sampled('')}`,
  walk_cut: () => 'heat.stop = select(4u, 5u, (*w).idle >= VT_MAX_IDLE);\n',
  dense1_cut: () => 'if (it >= KS_MAX_SPANS) { heat.stop = 4u; break; }\n',
  // The ray of the tile's middle row is the picture's own, also where only a part of its rows is marched again.
  fade_ray: () => 'let g = ks_ray_geom(vec2<u32>(min(id.x * 16u + 8u, band.w - 1u), vt_stats.heat[8]));\n',
  ray_empty: () => '',
  ray_out: () => 'heat_finish(gid, steps, g);\n',
  node_asks: lines => lines.replace(/asks = KS_ASKS_SCREENS;|return KS_ASKS_PRIM;/g, does => asked + does),
  light_aim: aim(1), dense1_aim: aim(2), denseN_aim: aim(3), prim_aim: aim(4),
  whole_aim: lines => `${lines}    let whole_col = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
    let g = KsGeom(m_eye, m_dir, m_dlen, jit.x, obs.reserved0.z - obs.screen_cfg.z, 0.0, 0.0, true, dv_termination_rate(l_ext_least(), whole_col), dv_termination_tau());
    let at_h = heat_index(gid.xy);
    vt_stats.heat[at_h + HEAT_requested] = 5u;
    vt_stats.heat[at_h + HEAT_kernel] = 5u;
    heat_begin(gid.xy, g);\n`,
  whole_out: () => '    heat_finish(gid.xy, steps, g);\n  } else {\n    vt_stats.heat[heat_index(gid.xy) + HEAT_stop] = 7u;\n  }\n',
  light_rest: rest, dense1_rest: rest, denseN_rest: rest, prim_rest: rest, whole_rest: rest,
};

const optionalParts: Record<string, Change> = {
  cl_mean_begin: () => `  let cl_mid = pixel_ray(vec2f(gid) * 2.0 + vec2f(1.0));
  let cl_col = obs.counts_pad.z == 2u && (obs.counts_pad.w & 0x100u) != 0u;
  let cl_g = KsGeom(u_acc.at.xyz + cl_mid.eye, cl_mid.dir, cl_mid.d_len, 0.5, obs.reserved0.z - obs.screen_cfg.z, 0.0, 0.0, true, dv_termination_rate(l_ext_least(), cl_col), dv_termination_tau());
  let cl_at = heat_index(gid);
  vt_stats.heat[cl_at + HEAT_requested] = 6u;
  vt_stats.heat[cl_at + HEAT_kernel] = 6u;
  heat_begin(gid, cl_g);\n`,
  cl_mean_end: () => '  heat_finish(gid, cl_steps, cl_g);\n',
};

/** The march that counts what each ray does. `march`: its text with the names of its parts in it (`markedShader`). */
export function heatCode(march: string) {
  let code = march;
  const counts = makeCounts(code.includes('fn cl_prim_at(') ? 'cl_prim_at(pr, i)' : 'pr.x + i');
  for (const name in counts) code = withWgslCount(code, name, counts[name]!);
  for (const name in optionalCounts) {
    if (new RegExp(`^[ \\t]*// #count ${name}$`, 'm').test(code)) code = withWgslCount(code, name, optionalCounts[name]!);
  }
  for (const name in parts) code = withWgslPart(code, name, parts[name]!);
  for (const name in optionalParts) {
    if (new RegExp(`^[ \\t]*// #part ${name}$`, 'm').test(code)) code = withWgslPart(code, name, optionalParts[name]!);
  }
  const left = /^[ \t]*\/\/ #count (\w+)$/m.exec(code);
  if (left) throw new Error(`The march counts "${left[1]}", and the view of its work does not`);
  const layout = { ...RAY, HEADER: HEADER_WORDS, WORDS: RAY_WORDS, EVENT: EVENT_WORDS };
  const constants = Object.entries(layout).map(([key, value]) => `const HEAT_${key} = ${value}u;`).join('\n');
  return plainWgsl(code) + '\n' + constants + '\n' + source;
}
