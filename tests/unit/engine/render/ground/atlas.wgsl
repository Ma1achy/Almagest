// #import ./noise.wgsl

const ATLAS_CELLS = 64.0;
const ATLAS_STORE = 68u;
const ATLAS_BLOCK_SIDE = 8u;
const ATLAS_TABLE_MASK = 16383u;
const ATLAS_PROBES = 16u;
const ATLAS_MAX_WALLS = 8u;

struct GroundUniform {
  eyeM: vec4f,
  rightM: vec4f,
  downM: vec4f,
  fwdM: vec4f,
  originM: vec4f,
  sunDir: vec4f,
  sunFlux: vec4f,
  skyZenith: vec4f,
  skyHorizon: vec4f,
  rayleigh: vec4f,
  mie: vec4f,
  ambientBounce: vec4f,
  atlasInfo: vec4u,
  heightBounds: vec4f,
  windDir: vec4f,
  waterLevel: vec4f,
  rockBeds: vec4f,
  rockJoints: vec4f,
  rockSlope: vec4f,
  rockWeathered: vec4f,
  rockFresh: vec4f,
  rockStain: vec4f,
  rockSecondary: vec4f,
  soilBase: vec4f,
  soilAlt: vec4f,
  sandColor: vec4f,
  sandParams: vec4f,
  snowColor: vec4f,
  snowParams: vec4f,
  iceColor: vec4f,
  turfColor: vec4f,
  turfGreen: vec4f,
  lavaParams: vec4f,
  waterColor: vec4f,
  stoneParams: vec4f,
  domainMin: vec4f,
  walls: array<vec4f, 32>,
}

struct PageHead {
  tag: vec4u,
  bounds: vec4f,
  origin: vec4f,
  offsets: vec4u,
}

@group(0) @binding(0) var<uniform> cfg: GroundUniform;
@group(0) @binding(1) var<storage, read> page_table: array<u32>;
@group(0) @binding(2) var<storage, read> page_heads: array<PageHead>;
@group(0) @binding(3) var<storage, read> page_blocks: array<vec4f>;
@group(0) @binding(4) var<storage, read> page_heights: array<vec2f>;
@group(0) @binding(5) var<storage, read> page_attrs: array<vec4u>;
@group(0) @binding(6) var<storage, read> scene_data: array<vec4f>;

fn stone_color_a() -> vec4f { return cfg.walls[28]; }
fn stone_color_b() -> vec4f { return cfg.walls[29]; }
fn relief_extra() -> vec4f { return cfg.walls[30]; }
fn wall_count() -> u32 { return min(u32(cfg.domainMin.w + 0.5), 7u); }
fn is_sphere() -> bool { return cfg.eyeM.w > 0.0; }
fn use_cone_start() -> bool { return (cfg.atlasInfo.z & 1u) != 0u; }
fn use_sub_blocks() -> bool { return (cfg.atlasInfo.z & 2u) != 0u; }
fn is_airless() -> bool { return (cfg.atlasInfo.z & 4u) != 0u; }
fn debug_mode() -> u32 { return (cfg.atlasInfo.z >> 4u) & 15u; }

struct SphereSpot { face: u32, uv: vec2f, front: f32, u_axis: vec3f, v_axis: vec3f, w_axis: vec3f }

fn sphere_spot(unit_p: vec3f) -> SphereSpot {
  let m = abs(unit_p);
  var a = 2u;
  if (m.x >= m.y && m.x >= m.z) { a = 0u; } else if (m.y >= m.z) { a = 1u; }
  let b = (a + 1u) % 3u;
  let c = (a + 2u) % 3u;
  var ua = vec3f(0.0); ua[b] = 1.0;
  var va = vec3f(0.0); va[c] = 1.0;
  let way = select(1.0, -1.0, unit_p[a] < 0.0);
  var wa = vec3f(0.0); wa[a] = way;
  return SphereSpot(2u * a + select(0u, 1u, unit_p[a] < 0.0), vec2f(unit_p[b], unit_p[c]) / max(m[a], 1e-9), m[a], ua, va, wa);
}

fn find_sphere_slot(face: u32, level: u32, ij: vec2u) -> u32 {
  let word = (face << 8u) | (level << 11u);
  let h = lattice_page(word, ij.x, ij.y, 0u);
  for (var k = 0u; k < ATLAS_PROBES; k++) {
    let e = page_table[(h + k) & ATLAS_TABLE_MASK];
    if (e == 0u) { break; }
    if ((e >> 16u) != (h >> 16u)) { continue; }
    let slot = (e & 0xffffu) - 1u;
    if (slot < cfg.atlasInfo.x) {
      let head = page_heads[slot];
      if ((head.tag.x & 0xffffu) == word && head.tag.y == ij.x && head.tag.z == ij.y) { return slot; }
    }
  }
  return 0xffffffffu;
}

struct AtlasHit {
  slot: u32,
  uv_cell: vec2f,
  texel_m: f32,
  found: bool,
}

fn find_local_slot(level: u32, ij: vec2u) -> u32 {
  let word = level << 11u;
  let h = lattice_page(word, ij.x, ij.y, 0u);
  for (var k = 0u; k < ATLAS_PROBES; k++) {
    let e = page_table[(h + k) & ATLAS_TABLE_MASK];
    if (e == 0u) { break; }
    if ((e >> 16u) != (h >> 16u)) { continue; }
    let slot = (e & 0xffffu) - 1u;
    if (slot < cfg.atlasInfo.x) {
      let head = page_heads[slot];
      if ((head.tag.x & 0xffffu) == word && head.tag.y == ij.x && head.tag.z == ij.y) { return slot; }
    }
  }
  return 0xffffffffu;
}

fn locate_local_page(xy: vec2f, fp_m: f32) -> AtlasHit {
  let count = cfg.atlasInfo.x;
  if (count == 0u) { return AtlasHit(0u, vec2f(0.0), 1.0, false); }
  let root = page_heads[0];
  let kind = (root.tag.w >> 8u) & 255u;
  if (kind == 2u) {
    let span0 = max(root.origin.z, 1e-4);
    let rel0 = clamp((xy - root.origin.xy) / span0, vec2f(0.0), vec2f(0.999999));
    let texel0 = span0 / ATLAS_CELLS;
    let max_lvl = max((root.tag.w >> 16u) & 255u, 1u);
    let wanted_f = clamp(log2(texel0 / max(fp_m * 0.55, 1e-4)), 0.0, f32(max_lvl));
    var level = u32(wanted_f);
    for (var tries = 0u; tries < 16u; tries++) {
      let across = f32(1u << level);
      let g = rel0 * across;
      let ij = clamp(vec2i(floor(g)), vec2i(0), vec2i((1 << level) - 1));
      let slot = find_local_slot(level, vec2u(ij));
      if (slot != 0xffffffffu) {
        let inside = clamp(g - vec2f(ij), vec2f(0.0), vec2f(1.0));
        return AtlasHit(slot, inside * ATLAS_CELLS, page_heads[slot].origin.w, true);
      }
      if (level == 0u) { break; }
      level--;
    }
    return AtlasHit(0u, rel0 * ATLAS_CELLS, root.origin.w, true);
  }
  var best_slot = 0xffffffffu;
  var best_rel = vec2f(0.0);
  var best_texel = 1e9;
  for (var s = 0u; s < 16u; s++) {
    if (s >= count) { break; }
    let head = page_heads[s];
    let rel = (xy - head.origin.xy) / max(head.origin.z, 1e-6);
    let margin = 1.0 / ATLAS_CELLS;
    if (rel.x >= margin && rel.x <= 1.0 - margin && rel.y >= margin && rel.y <= 1.0 - margin) {
      best_slot = s;
      best_rel = rel;
      best_texel = head.origin.w;
      if (head.origin.w >= 0.45 * fp_m) {
        return AtlasHit(s, rel * ATLAS_CELLS, head.origin.w, true);
      }
    }
  }
  if (best_slot != 0xffffffffu) {
    return AtlasHit(best_slot, best_rel * ATLAS_CELLS, best_texel, true);
  }
  let last = count - 1u;
  let head = page_heads[last];
  let rel = clamp((xy - head.origin.xy) / max(head.origin.z, 1e-6), vec2f(0.0), vec2f(1.0));
  return AtlasHit(last, rel * ATLAS_CELLS, head.origin.w, true);
}

fn locate_sphere_page(unit_p: vec3f, fp_m: f32) -> AtlasHit {
  let sp = sphere_spot(unit_p);
  let r_m = cfg.eyeM.w;
  let wanted_f = clamp(log2(r_m * sp.front * sqrt(sp.front) / (32.0 * max(fp_m, 1e-4))), 0.0, 24.0);
  var level = u32(wanted_f);
  for (var tries = 0u; tries < 26u; tries++) {
    let across = f32(1u << level);
    let g = (sp.uv + vec2f(1.0)) * 0.5 * across;
    let ij = clamp(vec2i(floor(g)), vec2i(0), vec2i((1 << level) - 1));
    let slot = find_sphere_slot(sp.face, level, vec2u(ij));
    if (slot != 0xffffffffu) {
      let inside = clamp(g - vec2f(ij), vec2f(0.0), vec2f(1.0));
      return AtlasHit(slot, inside * ATLAS_CELLS, page_heads[slot].origin.w, true);
    }
    if (level == 0u) { break; }
    level--;
  }
  return AtlasHit(0u, vec2f(0.0), 1.0, false);
}

fn locate_page(world_p: vec3f, fp_m: f32) -> AtlasHit {
  if (is_sphere()) {
    return locate_sphere_page(normalize(world_p), fp_m);
  }
  return locate_local_page(world_p.xy, fp_m);
}

fn block_bound_for(loc: AtlasHit) -> vec4f {
  if (!loc.found) {
    return vec4f(cfg.heightBounds.x, cfg.heightBounds.y, cfg.heightBounds.z, 0.0);
  }
  let head = page_heads[loc.slot];
  if (!use_sub_blocks()) {
    return vec4f(head.bounds.y, head.bounds.z, head.bounds.w, 0.0);
  }
  let bi = min(u32(loc.uv_cell.x / 8.0), ATLAS_BLOCK_SIDE - 1u);
  let bj = min(u32(loc.uv_cell.y / 8.0), ATLAS_BLOCK_SIDE - 1u);
  return page_blocks[head.offsets.y + bj * ATLAS_BLOCK_SIDE + bi];
}

fn block_bound_cone_r(loc: AtlasHit, r_cone: f32) -> vec4f {
  if (!loc.found) {
    return vec4f(cfg.heightBounds.x, cfg.heightBounds.y, cfg.heightBounds.z, 1.0);
  }
  let head = page_heads[loc.slot];
  if (!use_sub_blocks()) {
    return vec4f(head.bounds.y, head.bounds.z, head.bounds.w, 1.0);
  }
  if (!is_sphere()) {
    let b_span = max(head.origin.z / f32(ATLAS_BLOCK_SIDE), 1e-4);
    if (r_cone > 0.45 * b_span) {
      var cur_slot = loc.slot;
      for (var up_i = 0u; up_i < 6u; up_i++) {
        let ph = page_heads[cur_slot];
        if (ph.origin.z >= 3.0 * r_cone || ph.offsets.w == 0xffffffffu) {
          return vec4f(ph.bounds.y, ph.bounds.z, ph.bounds.w, 1.0);
        }
        cur_slot = ph.offsets.w;
      }
      let ph = page_heads[cur_slot];
      return vec4f(ph.bounds.y, ph.bounds.z, ph.bounds.w, 1.0);
    }
  }
  let bx_f = loc.uv_cell.x / 8.0;
  let by_f = loc.uv_cell.y / 8.0;
  let bi = i32(clamp(floor(bx_f), 0.0, f32(ATLAS_BLOCK_SIDE - 1u)));
  let bj = i32(clamp(floor(by_f), 0.0, f32(ATLAS_BLOCK_SIDE - 1u)));
  let ox = select(-1, 1, fract(bx_f) >= 0.5);
  let oy = select(-1, 1, fract(by_f) >= 0.5);
  var low_m = 1e30;
  var high_m = -1e30;
  var steep = 0.0;
  var max_rock = 0.0;
  for (var dy = 0; dy <= 1; dy++) {
    let jj = u32(clamp(bj + dy * oy, 0, i32(ATLAS_BLOCK_SIDE - 1u)));
    for (var dx = 0; dx <= 1; dx++) {
      let ii = u32(clamp(bi + dx * ox, 0, i32(ATLAS_BLOCK_SIDE - 1u)));
      let b = page_blocks[head.offsets.y + jj * ATLAS_BLOCK_SIDE + ii];
      low_m = min(low_m, b.x);
      high_m = max(high_m, b.y);
      steep = max(steep, b.z);
      max_rock = max(max_rock, b.w);
    }
  }
  return vec4f(low_m, high_m, steep, max_rock);
}

fn block_exit_local(loc: AtlasHit, q: vec3f, ray_d: vec3f) -> f32 {
  if (!loc.found || is_sphere()) { return 1e30; }
  let head = page_heads[loc.slot];
  let b_span = max(head.origin.z / f32(ATLAS_BLOCK_SIDE), 1e-4);
  let bx = floor((q.x - head.origin.x) / b_span);
  let by = floor((q.y - head.origin.y) / b_span);
  let x0 = head.origin.x + bx * b_span;
  let x1 = x0 + b_span;
  let y0 = head.origin.y + by * b_span;
  let y1 = y0 + b_span;
  let tx = select(select(1e30, (x0 - q.x) / ray_d.x, ray_d.x < -1e-6), (x1 - q.x) / ray_d.x, ray_d.x > 1e-6);
  let ty = select(select(1e30, (y0 - q.y) / ray_d.y, ray_d.y < -1e-6), (y1 - q.y) / ray_d.y, ray_d.y > 1e-6);
  return max(min(tx, ty), 0.0) + min(0.015 * b_span, 2.0);
}

fn page_exit_local(loc: AtlasHit, q: vec3f, ray_d: vec3f) -> f32 {
  if (!loc.found || is_sphere()) { return 1e30; }
  let head = page_heads[loc.slot];
  let span = max(head.origin.z, 1e-4);
  let x0 = head.origin.x;
  let x1 = x0 + span;
  let y0 = head.origin.y;
  let y1 = y0 + span;
  let tx = select(select(1e30, (x0 - q.x) / ray_d.x, ray_d.x < -1e-6), (x1 - q.x) / ray_d.x, ray_d.x > 1e-6);
  let ty = select(select(1e30, (y0 - q.y) / ray_d.y, ray_d.y < -1e-6), (y1 - q.y) / ray_d.y, ray_d.y > 1e-6);
  return max(min(tx, ty), 0.0) + min(0.005 * span, 2.0);
}

fn block_margin(blk: vec4f) -> f32 {
  let slope_k = sqrt(1.0 + min(blk.z * blk.z, 20.0));
  let rock_m = select(0.0, cfg.rockJoints.w * slope_k + 1.2, blk.w > 0.02 || blk.z > cfg.rockSlope.x * 0.85);
  let stone_m = select(0.0, min(cfg.stoneParams.y * 0.75, 0.16), cfg.stoneParams.x > 0.001);
  let detail_m = abs(cfg.sandColor.w) + abs(cfg.lavaParams.w) + abs(cfg.turfGreen.w);
  return rock_m + stone_m + detail_m + 0.22;
}

struct PageData {
  height_m: f32,
  lost_slope2: f32,
  grad_xy: vec2f,
  texel_m: f32,
  scree: f32,
  turf: f32,
  snow: f32,
  wet: f32,
  rock: f32,
  runoff: f32,
  water_depth_m: f32,
  rubble: f32,
  albedo_rgb: vec3f,
  albedo_w: f32,
  extra_rough: f32,
  ice: f32,
  sky_ao: f32,
  glow_t: f32,
}

// source: Fritsch & Carlson 1980, monotone piecewise cubic Hermite avoids overshoot ringing on sharp ridges
fn pchip_1d(r0: f32, r1: f32, r2: f32, r3: f32, t: f32) -> vec2f {
  let d0 = r1 - r0;
  let d1 = r2 - r1;
  let d2 = r3 - r2;
  let m1 = select(0.0, (2.0 * d0 * d1) / (d0 + d1), d0 * d1 > 0.0);
  let m2 = select(0.0, (2.0 * d1 * d2) / (d1 + d2), d1 * d2 > 0.0);
  let t2 = t * t;
  let t3 = t2 * t;
  let val = (2.0 * t3 - 3.0 * t2 + 1.0) * r1 + (t3 - 2.0 * t2 + t) * m1 + (-2.0 * t3 + 3.0 * t2) * r2 + (t3 - t2) * m2;
  let deriv = (6.0 * t2 - 6.0 * t) * r1 + (3.0 * t2 - 4.0 * t + 1.0) * m1 + (-6.0 * t2 + 6.0 * t) * r2 + (3.0 * t2 - 2.0 * t) * m2;
  return vec2f(val, deriv);
}

// source: Fritsch & Carlson 1980 separable monotone bicubic over 4x4 texel stencil in 2-texel halo page
fn read_height_bicubic(slot: u32, uv_cell: vec2f) -> vec4f {
  let head = page_heads[slot];
  let p = clamp(uv_cell, vec2f(0.0), vec2f(ATLAS_CELLS)) + vec2f(1.0);
  let i = vec2u(clamp(vec2i(floor(p)), vec2i(1), vec2i(i32(ATLAS_STORE) - 3)));
  let f = p - vec2f(i);
  let base = head.offsets.x;

  var rh: array<f32, 4>;
  var rdx: array<f32, 4>;
  for (var ry = 0u; ry < 4u; ry++) {
    let row_off = base + (i.y + ry - 1u) * ATLAS_STORE + (i.x - 1u);
    let r0 = page_heights[row_off].x;
    let r1 = page_heights[row_off + 1u].x;
    let r2 = page_heights[row_off + 2u].x;
    let r3 = page_heights[row_off + 3u].x;
    let e = pchip_1d(r0, r1, r2, r3, f.x);
    rh[ry] = e.x;
    rdx[ry] = e.y;
  }

  let vy = pchip_1d(rh[0], rh[1], rh[2], rh[3], f.y);
  let vx = pchip_1d(rdx[0], rdx[1], rdx[2], rdx[3], f.y);
  let h_val = vy.x;
  let dh_u = vx.x;
  let dh_v = vy.y;

  let k00 = base + i.y * ATLAS_STORE + i.x;
  let l00 = page_heights[k00].y;
  let l10 = page_heights[k00 + 1u].y;
  let l01 = page_heights[k00 + ATLAS_STORE].y;
  let l11 = page_heights[k00 + ATLAS_STORE + 1u].y;
  let lost2 = mix(mix(l00, l10, clamp(f.x, 0.0, 1.0)), mix(l01, l11, clamp(f.x, 0.0, 1.0)), clamp(f.y, 0.0, 1.0));
  let inv_cell = 1.0 / max(head.origin.w, 1e-6);
  return vec4f(head.bounds.x + h_val, max(lost2, 0.0), dh_u * inv_cell, dh_v * inv_cell);
}

fn read_attrs_bilinear(slot: u32, uv_cell: vec2f) -> array<vec4f, 4> {
  let head = page_heads[slot];
  let p = clamp(uv_cell, vec2f(0.0), vec2f(ATLAS_CELLS)) + vec2f(1.0);
  let i = vec2u(min(u32(floor(p.x)), ATLAS_STORE - 2u), min(u32(floor(p.y)), ATLAS_STORE - 2u));
  let f = p - vec2f(i);
  let base = head.offsets.z;
  let k00 = base + i.y * ATLAS_STORE + i.x;
  let k10 = k00 + 1u;
  let k01 = k00 + ATLAS_STORE;
  let k11 = k01 + 1u;
  let a = mix(mix(unpack4x8unorm(page_attrs[k00].x), unpack4x8unorm(page_attrs[k10].x), f.x), mix(unpack4x8unorm(page_attrs[k01].x), unpack4x8unorm(page_attrs[k11].x), f.x), f.y);
  let b = mix(mix(unpack4x8unorm(page_attrs[k00].y), unpack4x8unorm(page_attrs[k10].y), f.x), mix(unpack4x8unorm(page_attrs[k01].y), unpack4x8unorm(page_attrs[k11].y), f.x), f.y);
  let c00 = unpack4x8unorm(page_attrs[k00].z);
  let c10 = unpack4x8unorm(page_attrs[k10].z);
  let c01 = unpack4x8unorm(page_attrs[k01].z);
  let c11 = unpack4x8unorm(page_attrs[k11].z);
  let c_rgb = mix(mix(c00.rgb * c00.rgb, c10.rgb * c10.rgb, f.x), mix(c01.rgb * c01.rgb, c11.rgb * c11.rgb, f.x), f.y);
  let c_w = mix(mix(c00.w, c10.w, f.x), mix(c01.w, c11.w, f.x), f.y);
  let d = mix(mix(unpack4x8unorm(page_attrs[k00].w), unpack4x8unorm(page_attrs[k10].w), f.x), mix(unpack4x8unorm(page_attrs[k01].w), unpack4x8unorm(page_attrs[k11].w), f.x), f.y);
  return array<vec4f, 4>(a, b, vec4f(c_rgb, c_w), vec4f(d.x * d.x, d.y, d.z, d.w));
}

fn sample_page(world_p: vec3f, fp_m: f32) -> PageData {
  let loc = locate_page(world_p, fp_m);
  if (!loc.found) {
    return PageData(0.0, 0.0, vec2f(0.0), 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, vec3f(0.0), 0.0, 0.0, 0.0, 1.0, 0.0);
  }
  let h = read_height_bicubic(loc.slot, loc.uv_cell);
  let ab = read_attrs_bilinear(loc.slot, loc.uv_cell);
  var res = PageData(h.x, h.y, h.zw, loc.texel_m, ab[0].x, ab[0].y, ab[0].z, ab[0].w, ab[1].x, ab[1].y, ab[1].z * 10.0, ab[1].w, ab[2].rgb, ab[2].w, ab[3].x, ab[3].y, ab[3].z, ab[3].w);
  let head = page_heads[loc.slot];
  let kind = (head.tag.w >> 8u) & 255u;
  if (!is_sphere() && head.offsets.w != 0xffffffffu) {
    let rel = loc.uv_cell / ATLAS_CELLS;
    let edge = min(min(rel.x, 1.0 - rel.x), min(rel.y, 1.0 - rel.y));
    let is_clipmap = kind == 0u;
    var blend = 1.0;
    if (is_clipmap) {
      blend = smoothstep(0.02, 0.14, edge);
    } else if (kind == 2u) {
      // source: continuous quadtree transition to parent near coarse sibling borders and across fp levels
      let lvl = head.tag.w & 255u;
      let root = page_heads[0];
      let texel0 = max(root.origin.z, 1e-4) / ATLAS_CELLS;
      let wanted_f = log2(texel0 / max(fp_m * 0.55, 1e-4));
      let level_blend = smoothstep(f32(lvl) - 0.15, f32(lvl) + 0.55, wanted_f);
      let ij = vec2i(i32(head.tag.y), i32(head.tag.z));
      let max_i = (1 << lvl) - 1;
      var border_coarse = 0.0;
      if (rel.x < 0.08 && ij.x > 0 && find_local_slot(lvl, vec2u(u32(ij.x - 1), u32(ij.y))) == 0xffffffffu) {
        border_coarse = max(border_coarse, 1.0 - smoothstep(0.0, 0.08, rel.x));
      }
      if (rel.x > 0.92 && ij.x < max_i && find_local_slot(lvl, vec2u(u32(ij.x + 1), u32(ij.y))) == 0xffffffffu) {
        border_coarse = max(border_coarse, 1.0 - smoothstep(0.0, 0.08, 1.0 - rel.x));
      }
      if (rel.y < 0.08 && ij.y > 0 && find_local_slot(lvl, vec2u(u32(ij.x), u32(ij.y - 1))) == 0xffffffffu) {
        border_coarse = max(border_coarse, 1.0 - smoothstep(0.0, 0.08, rel.y));
      }
      if (rel.y > 0.92 && ij.y < max_i && find_local_slot(lvl, vec2u(u32(ij.x), u32(ij.y + 1))) == 0xffffffffu) {
        border_coarse = max(border_coarse, 1.0 - smoothstep(0.0, 0.08, 1.0 - rel.y));
      }
      blend = level_blend * (1.0 - border_coarse);
    }
    if (blend < 0.999) {
      let parent_slot = head.offsets.w;
      let phead = page_heads[parent_slot];
      let prel = clamp((world_p.xy - phead.origin.xy) / max(phead.origin.z, 1e-6), vec2f(0.0), vec2f(1.0));
      let ph = read_height_bicubic(parent_slot, prel * ATLAS_CELLS);
      let pab = read_attrs_bilinear(parent_slot, prel * ATLAS_CELLS);
      res.height_m = mix(ph.x, res.height_m, blend);
      res.lost_slope2 = mix(ph.y, res.lost_slope2, blend);
      res.grad_xy = mix(ph.zw, res.grad_xy, blend);
      res.texel_m = mix(phead.origin.w, res.texel_m, blend);
      res.scree = mix(pab[0].x, res.scree, blend);
      res.turf = mix(pab[0].y, res.turf, blend);
      res.snow = mix(pab[0].z, res.snow, blend);
      res.wet = mix(pab[0].w, res.wet, blend);
      res.rock = mix(pab[1].x, res.rock, blend);
      res.runoff = mix(pab[1].y, res.runoff, blend);
      res.water_depth_m = mix(pab[1].z * 10.0, res.water_depth_m, blend);
      res.rubble = mix(pab[1].w, res.rubble, blend);
      res.albedo_rgb = mix(pab[2].rgb, res.albedo_rgb, blend);
      res.albedo_w = mix(pab[2].w, res.albedo_w, blend);
      res.extra_rough = mix(pab[3].x, res.extra_rough, blend);
      res.ice = mix(pab[3].y, res.ice, blend);
      res.sky_ao = mix(pab[3].z, res.sky_ao, blend);
      res.glow_t = mix(pab[3].w, res.glow_t, blend);
    }
  }
  return res;
}

fn sphere_page_normal(unit_p: vec3f, page: PageData) -> vec3f {
  let sp = sphere_spot(unit_p);
  let f = sp.front;
  // source: exact inverse metric of gnomonic cube-sphere map dp/du = f*(u_axis - u*f*p)
  let g_u = f * (sp.u_axis - sp.uv.x * f * unit_p);
  let g_v = f * (sp.v_axis - sp.uv.y * f * unit_p);
  let g11 = dot(g_u, g_u);
  let g12 = dot(g_u, g_v);
  let g22 = dot(g_v, g_v);
  let det = max(g11 * g22 - g12 * g12, 1e-6);
  let a = (g22 * page.grad_xy.x - g12 * page.grad_xy.y) / det;
  let b = (g11 * page.grad_xy.y - g12 * page.grad_xy.x) / det;
  return normalize(unit_p - (a * g_u + b * g_v));
}

fn has_sphere_anchor() -> bool {
  return is_sphere() && dot(cfg.originM.xyz, cfg.originM.xyz) > 0.5;
}

fn world_altitude(world_p: vec3f) -> f32 {
  if (is_sphere()) {
    let r_m = cfg.eyeM.w;
    if (has_sphere_anchor()) {
      let a = dot(cfg.originM.xyz, world_p);
      let b = dot(world_p, world_p) / max(r_m, 1.0);
      let e = 2.0 * a + b;
      return e / (sqrt(max(1.0 + e / max(r_m, 1.0), 1e-6)) + 1.0);
    }
    return length(world_p) - r_m;
  }
  return world_p.z;
}

fn world_up(world_p: vec3f) -> vec3f {
  if (is_sphere()) {
    if (has_sphere_anchor()) {
      return normalize(cfg.originM.xyz + world_p / max(cfg.eyeM.w, 1.0));
    }
    return normalize(world_p);
  }
  return vec3f(0.0, 0.0, 1.0);
}
