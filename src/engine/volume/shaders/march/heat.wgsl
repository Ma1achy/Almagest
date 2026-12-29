struct HeatCounts {
  steps: u32, useful: u32, samples: u32, cells: u32, deepest: u32,
  clouds: u32, regions: u32, shells: u32, nebulae: u32, clusters: u32, sums: u32, screens: u32,
  levels: u32, previous: i32, stop: u32, cause: u32, slot: u32, end: f32,
}
var<private> heat: HeatCounts;
var<private> heat_picked: bool;
var<private> heat_active: bool;
var<private> heat_span: u32;
var<private> heat_start: vec4f;
var<private> heat_steps: u32;
var<private> heat_shift: f32;
var<private> heat_scale: f32;

fn heat_index(gid: vec2u) -> u32 {
  return HEAT_HEADER + HEAT_WORDS * ((gid.y - vt_stats.heat[2]) * band.w + gid.x);
}

fn heat_event(tag: u32) -> u32 {
  let n = vt_stats.heat[4];
  vt_stats.heat[4] = n + 1u;
  let at = vt_stats.heat[3] + n * HEAT_EVENT;
  if (at + HEAT_EVENT > arrayLength(&vt_stats.heat)) { return 0u; }
  vt_stats.heat[at] = tag;
  return at;
}

fn heat_close() {
  if (heat_span == 0u) { return; }
  let gain = vec4f(m_tau, l_show(m_emis)) - heat_start;
  vt_stats.heat[heat_span + 3u] = heat.steps - heat_steps;
  vt_stats.heat[heat_span + 4u] = bitcast<u32>(gain.x);
  for (var j = 0u; j < 3u; j++) {
    vt_stats.heat[heat_span + 5u + j] = bitcast<u32>(gain[1u + j] * heat_scale);
  }
  heat_span = 0u;
}

fn heat_open(a: f32, b: f32) {
  heat.end = b;
  if (!heat_picked) { return; }
  heat_close();
  heat_start = vec4f(m_tau, l_show(m_emis));
  heat_steps = heat.steps;
  heat_span = heat_event(1u);
  if (heat_span == 0u) { return; }
  vt_stats.heat[heat_span + 1u] = bitcast<u32>(a + heat_shift);
  vt_stats.heat[heat_span + 2u] = bitcast<u32>(b + heat_shift);
}

fn heat_cell(sys: u32, node: u32) {
  let page = vt_nodes[node];
  let level = vt_node_level(page);
  if (heat.cells == 0u || heat.previous != level) { heat.levels += 1u; }
  heat.previous = level;
  heat.cells += 1u;
  heat.deepest = max(heat.deepest, u32(max(0, level - vt_systems[sys].root_lo.w)));
  if (!heat_picked) { return; }
  let at = heat_event(2u);
  if (at == 0u) { return; }
  vt_stats.heat[at + 1u] = sys;
  vt_stats.heat[at + 2u] = node;
  vt_stats.heat[at + 3u] = bitcast<u32>(level);
  for (var j = 0u; j < 3u; j++) { vt_stats.heat[at + 4u + j] = bitcast<u32>(page.cell[j]); }
}

fn heat_read(sys: u32, slot: u32, kind: u32) {
  if (kind == VT_PRIM_CLOUD) { heat.clouds += 1u; }
  if (kind == VT_PRIM_HII) { heat.regions += 1u; }
  if (kind == VT_PRIM_SHELL) { heat.shells += 1u; }
  if (kind == VT_PRIM_PN) { heat.nebulae += 1u; }
  if (kind == VT_PRIM_CLUSTER) { heat.clusters += 1u; }
  if (kind == VT_PRIM_SUM) { heat.sums += 1u; }
  if (!heat_picked) { return; }
  let at = heat_event(3u);
  if (at == 0u) { return; }
  let q = vt_prims_buf[slot];
  vt_stats.heat[at + 1u] = kind;
  vt_stats.heat[at + 2u] = sys;
  vt_stats.heat[at + 3u] = slot;
  for (var j = 0u; j < 3u; j++) { vt_stats.heat[at + 4u + j] = bitcast<u32>(q.centre[j]); }
  vt_stats.heat[at + 7u] = bitcast<u32>(q.params.x);
}

fn heat_step(end: f32) {
  heat.steps += 1u;
  heat.end = end;
  heat_active = false;
}

fn heat_interval(a: f32, b: f32, dtau: f32, add: Light) {
  if (a == b) { heat.screens += 1u; return; }
  heat.end = b;
  if (!heat_active && (dtau > 0.0 || l_any(add))) {
    heat_active = true;
    heat.useful += 1u;
  }
}

fn heat_begin(gid: vec2u, g: KsGeom) {
  heat = HeatCounts(0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0u, 0, 0u, 0u, 0u, g.near);
  heat_active = false;
  heat_span = 0u;
  heat_picked = gid.x == vt_stats.heat[0] && gid.y == vt_stats.heat[1];
  heat_shift = obs.screen_cfg.z;
  heat_scale = obs.flux_cfg.y / (g.d_len * g.d_len * g.d_len);
  heat.end = g.near;
  if (heat_picked) {
    for (var i = 0u; i < 3u; i++) { vt_stats.heat[5u + i] = bitcast<u32>(g.dir[i]); }
  }
}

fn heat_finish(gid: vec2u, steps: u32, g: KsGeom) {
  heat_close();
  if (heat.stop == 0u) {
    heat.stop = select(1u, 2u, g.k_term * m_tau > g.term_tau);
    if (steps >= DV_MAX_STEPS) { heat.stop = 3u; }
  }
  let at = heat_index(gid);
  vt_stats.heat[at + HEAT_stop] = heat.stop;
  vt_stats.heat[at + HEAT_steps] = steps;
  vt_stats.heat[at + HEAT_empty] = steps - heat.useful;
  vt_stats.heat[at + HEAT_samples] = heat.samples;
  vt_stats.heat[at + HEAT_levels] = heat.levels;
  vt_stats.heat[at + HEAT_cells] = heat.cells;
  vt_stats.heat[at + HEAT_deepest] = heat.deepest;
  vt_stats.heat[at + HEAT_clouds] = heat.clouds;
  vt_stats.heat[at + HEAT_regions] = heat.regions;
  vt_stats.heat[at + HEAT_shells] = heat.shells;
  vt_stats.heat[at + HEAT_nebulae] = heat.nebulae;
  vt_stats.heat[at + HEAT_clusters] = heat.clusters;
  vt_stats.heat[at + HEAT_sums] = heat.sums;
  vt_stats.heat[at + HEAT_screens] = heat.screens;
  vt_stats.heat[at + HEAT_endU] = bitcast<u32>(heat.end + heat_shift);
  vt_stats.heat[at + HEAT_tau] = bitcast<u32>(m_tau);
  let lit = l_show(m_emis) * heat_scale;
  let tr = l_show(m_trans);
  for (var i = 0u; i < 3u; i++) {
    vt_stats.heat[at + HEAT_light + i] = bitcast<u32>(lit[i]);
    vt_stats.heat[at + HEAT_transmission + i] = bitcast<u32>(tr[i]);
  }
}
