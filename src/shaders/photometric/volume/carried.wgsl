// Gas and stars carried off their disc (photometric/volume/carried.ts): appended to the march of a scene that holds any,
// by volume/carried-wgsl.ts. A scene without them compiles the shaders it always did.
//
// At a point of such a galaxy a brick on the octree's node says where the gas there came from. The disc's own maps, layers
// and star map are read at that place, thinner by as much as the sheet was drawn out; what has no one place of origin lies
// there as plain gas. The noise is that of the place the gas is in now: eddies are made anew within a turnover.
const CG_CELLS: f32 = 8.0;
const CG_BLOCK: f32 = 10.0;      // stored texels a side of a block
const CG_GRID: vec2u = vec2u(8u, 16u);  // bricks along x and y (two blocks wide each)
const CG_FIRST: f32 = 65.0;      // first slice in the texture of small tiles
struct CgGas { one: f32, at: vec3f, thin: f32, gas: f32, stars: f32, still: f32 }
var<private> cg_on: bool = false;
// The last node looked up, and its brick (0: none).
var<private> cg_sys: u32 = 0xFFFFFFFFu;
var<private> cg_lo: vec3f; var<private> cg_edge: f32 = 0.0; var<private> cg_slot: u32 = 0u;

// Level of the nodes that hold bricks, 0x80000000 in w where the galaxy has none.
fn cg_level(sys: u32) -> i32 { return i32(vt_systems[sys].key.w) - VT_LEVEL_BIAS; }
fn cg_has(sys: u32) -> bool { return vt_systems[sys].key.w != 0u; }
fn cg_texel(sys: u32) -> f32 { return vt_edge(cg_level(sys)) / CG_CELLS; }
fn cg_reach(sys: u32) -> f32 { return bitcast<f32>(vt_systems[sys].key.z); }

// Glow of the gas over its share in the undisturbed disc: gas makes stars as its column to the power 1.4
// (Kennicutt 1998). The young stars of a smooth map have it already, in full (carried.ts birthplaces).
fn cg_births(thin: f32) -> f32 { return pow(clamp(thin, 0.02, 8.0), 0.4); }

fn cg_read(sys: u32, pl: vec3f) -> CgGas {
  if (sys != cg_sys || any(pl < cg_lo) || any(pl >= cg_lo + cg_edge)) {
    cg_sys = sys;
    let n = vt_locate(sys, VT_NONE, pl, cg_level(sys));
    if (n == VT_NONE) { cg_edge = 0.0; cg_slot = 0u; return CgGas(0.0, pl, 0.0, 0.0, 0.0, 0.0); }
    let node = vt_nodes[n];
    cg_edge = vt_edge(vt_node_level(node));
    cg_lo = vec3f(node.cell.xyz) * cg_edge;
    cg_slot = select(0u, node.spare, vt_node_level(node) == cg_level(sys));
  }
  if (cg_slot == 0u) { return CgGas(0.0, pl, 0.0, 0.0, 0.0, 0.0); }
  let s = cg_slot - 1u;
  let corner = vec3f(f32(s % CG_GRID.x) * 2.0 * CG_BLOCK, f32((s / CG_GRID.x) % CG_GRID.y) * CG_BLOCK, CG_FIRST + f32(s / (CG_GRID.x * CG_GRID.y)) * CG_BLOCK);
  let t = corner + 1.0 + clamp((pl - cg_lo) / cg_edge, vec3f(0.0), vec3f(1.0)) * CG_CELLS;
  let size = vec3f(textureDimensions(t_tiles));
  let a = textureSampleLevel(t_tiles, s_vt, t / size, 0.0);
  let b = textureSampleLevel(t_tiles, s_vt, (t + vec3f(CG_BLOCK, 0.0, 0.0)) / size, 0.0);
  if (a.w <= 0.0) { return CgGas(0.0, pl, 0.0, b.y, b.z, 0.0); }
  return CgGas(a.w, a.xyz / a.w, b.x / a.w, b.y, b.z, min(b.w, a.w));
}

fn vt_gas_direct_with_heights(sys: u32, pl: vec3f, fpl: f32) -> VtGasAndHeights {
  cg_on = cg_has(sys);
  if (!cg_on) { return vt_gas_in_disc(sys, pl, fpl); }
  let c = cg_read(sys, pl);
  let speed = max(length(vt_hint_dl), 1e-30);
  let cell = cg_texel(sys);
  if (c.one <= 0.0 && c.gas <= 0.0) {
    vt_hint = vec3f(3.0 * cell / speed, 1.0 / speed, 0.0);
    return VtGasAndHeights(VtGasDirect(vec4f(0.0), 0.0, 1e3, 0.0, 0.0, 0.0), vt_heights(pl));
  }
  var g = vt_gas_in_disc(sys, c.at, fpl);
  let share = c.one * c.thin;
  g.gd.a *= share;
  g.gd.clumped *= share;
  g.gd.young *= share * cg_births(c.thin);
  g.gd.dig *= share * cg_births(c.thin);
  // Loose gas is given as a density: as much warm gas in the layer's own law as makes it here.
  var loose = 0.0;
  if (c.gas > 0.0) {
    let amp = vt_tables[vt_sys_row + VT_SYS_COMP + VT_PART_GEOM].y;
    let sheet = g.gd.a.x + g.gd.a.y + g.gd.a.z + g.gd.a.w;
    loose = amp * c.gas * 2.0 * g.hs.h.z;
    loose = loose / max(loose + sheet, 1e-30);
    g.gd.d = clamp(g.gd.d, -12.0 * g.hs.h.z, 12.0 * g.hs.h.z);
    g.gd.a.z += amp * c.gas / vt_sech2(g.gd.d, g.hs.h.z);
  }
  // No step longer than the way to the sheet from any side, nor than two cells where strands meet.
  var far = abs(g.gd.d);
  if (c.gas > 0.0) { far = min(far, 4.0 * cell); }
  // Loose gas is smooth over a cell: where it is most of what is there, a thin sheet's height does not set the step.
  vt_hint = vec3f(far / speed, 1.0 / speed, max(min(g.hs.h.x, min(g.hs.h.y, g.hs.h.z)), 0.5 * cell * loose));
  return g;
}

// The first step into a node, before anything is known there.
fn m_sheet_step(sys: u32, pl: vec3f, dl: vec3f, fpl: f32) -> f32 {
  if (!cg_has(sys)) { return m_disc_step(sys, pl, dl, fpl); }
  return cg_texel(sys) / max(length(dl), 1e-30);
}

// The noise of a point that has left its disc is that of the place, not of a height above a sheet.
fn dust_point(rel: vec3f, mid: f32) -> vec3f { if (cg_on) { return rel; } return vec3f(rel.xy, dust_drawn_out(rel.z - dust_mid(mid))); }

fn star_bound(i: u32) -> vec3f {
  if (!cg_has(i)) { return star_bound_disc(i); }
  return vec3f(min(1.0, clips[i].cfg.w / cg_reach(i)));
}

// The disc's stars at a place in it (star_in_disc without bulge and halo): old ones and the bar, and the young.
struct CgStars { old: Light, young: Light }
fn cg_disc_stars(q: vec3f, fp: f32) -> CgStars {
  let r = star_span() * clips[stellar_sys].cfg.w;
  let uv = (q.xy / r + 1.0) * 0.5;
  var surf = vec4f(0.0);
  var lay = vec4f(0.0, 0.0, 1.0, 1.0);
  var own = vec4f(0.0, 1.0, 0.0, 1.0);
  if (all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0))) {
    let n = f32(textureDimensions(t_star).x);
    let level = log2(max(fp * n / (2.0 * r), 1.0));
    surf = textureSampleLevel(t_star, s_star, uv, 2 * i32(stellar_sys), level);
    lay = textureSampleLevel(t_star_layers, s_star, (q.xy / clips[stellar_sys].cfg.w + 1.0) * 0.5, i32(stellar_sys), 0.0);
    if (surf.y + surf.z > 0.0) { own = own_layer(surf.yz, textureSampleLevel(t_star, s_star, uv, 2 * i32(stellar_sys) + 1, level), lay); }
  }
  let disc = disc_density(q, fp, surf, lay, own);
  return CgStars(spectrum(4u) * disc.thick + spectrum(3u) * disc.old + spectrum(6u) * disc.young.z + spectrum(2u) * bar_density(q, fp),
    spectrum(5u) * disc.young.x + spectrum(7u) * disc.young.y);
}
// Disc and bar go with the sheet; bulge and halo stay round the core. A wind takes the gas and what is born in it alone.
fn star_local(p: vec3f, fp: f32, world: vec3f) -> Light {
  if (!cg_has(stellar_sys)) { return star_in_disc(p, fp, world); }
  var j = spectrum(0u) * bulge_density(p, fp, fp) + spectrum(1u) * halo_density(p, fp);
  let c = cg_read(stellar_sys, p);
  // Gas without one place of origin bears its share of the young as well: as much of their light as it is of the gas.
  let gas = bitcast<f32>(vt_systems[stellar_sys].key.y);
  if (c.gas > 0.0) { j += (spectrum(5u) + spectrum(7u)) * (c.gas * abs(gas)); }
  if (gas < 0.0) {
    j += cg_disc_stars(p, fp).old;
    if (c.one > 0.0) { j += cg_disc_stars(c.at, fp).young * (c.one * c.thin); }
    return j;
  }
  if (c.stars > 0.0) { j += (spectrum(3u) + spectrum(4u) + spectrum(6u)) * c.stars; }
  if (c.still <= 0.0) { return j; }
  let s = cg_disc_stars(c.at, fp);
  return j + (s.old + s.young * select(cg_births(c.thin), 1.0, vt_systems[stellar_sys].key.x != 0u)) * (c.still * c.thin);
}
fn dv_level_w(p: vec3f) -> f32 {
  var w = dv_level_disc(p);
  for (var i = 0u; i < u32(clips[0].cfg.z); i++) {
    if (cg_has(i)) { w = min(w, 1.5 * cg_texel(i) / length(clips[i].lv[0].xyz)); }
  }
  return w;
}
