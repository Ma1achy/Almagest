// #import ./config.wgsl
// source: cloud/planet-clouds-4 grow.rs (Vox::read, Vox::way, Vox::ext); km

struct VoxRead {
  depth: f32,
  dry: f32,
  base: f32,
  hit: bool,
}

fn vox_slot(base: u32, vi: u32) -> u32 { return base + vi * 12u + select(100u, 30u, vi < 2u); }

fn vox_proj(base: u32, vi: u32, p: vec3f) -> vec3f {
  let vs = vox_slot(base, vi);
  let vc = cl_config(vs);
  let ve = cl_config(vs + 1u);
  let vn = cl_config(vs + 2u);
  let rr = cl_r(base) + cl_height(base, p);
  return vec3f(dot(ve.xyz, p) + ve.w, dot(vn.xyz, p) + vn.w, dot(vc.xyz, p) + vc.w) / rr;
}

fn vox_xy(base: u32, q: vec3f) -> vec2f {
  let s = length(q.xy);
  let k = select(atan2(s, q.z) / max(s, 1e-12), 1.0, s < 1e-9) * cl_r(base);
  return q.xy * k;
}

fn vox_cell(off: u32, idx: u32) -> vec2f {
  return unpack2x16float(bitcast<u32>(cl_vox_word(off + idx)));
}

fn vox_read(base: u32, vi: u32, p: vec3f) -> VoxRead {
  let vs = vox_slot(base, vi);
  let vk = cl_config(vs + 3u);
  if (vk.w == PUFF_KIND) { return puff_read(base, vs, p); }
  let vat = bitcast<vec4u>(cl_config(vs + 4u));
  let q = vox_proj(base, vi, p);
  let xy = vox_xy(base, q);
  let c = vk.x;
  let u = (xy.x + vk.y) / c - 0.5;
  let vv = (xy.y + vk.y) / c - 0.5;
  let w = cl_height(base, p) / c;
  let nx = vat.z;
  let nz = vat.w;
  if (q.z < 0.99 || u < 0.0 || vv < 0.0 || w < 0.0 || u >= f32(nx) - 1.001 || vv >= f32(nx) - 1.001 || w >= f32(nz) - 1.001) {
    return VoxRead(0.0, 0.0, 0.0, false);
  }
  let i = u32(u);
  let j = u32(vv);
  let k = u32(w);
  let a = u - f32(i);
  let b = vv - f32(j);
  let t = w - f32(k);
  let o = (k * nx + j) * nx + i;
  let nn = nx * nx;
  let off = vat.x;
  var at: array<vec2f, 8>;
  for (var m = 0u; m < 8u; m++) { at[m] = vox_cell(off, o + (m & 1u) + ((m >> 1u) & 1u) * nx + (m >> 2u) * nn); }
  let lo = mix(mix(at[0], at[1], a), mix(at[2], at[3], a), b);
  let hi = mix(mix(at[4], at[5], a), mix(at[6], at[7], a), b);
  let r = mix(lo, hi, t);
  let foot = cl_field(vat.y + j * nx + i);
  return VoxRead(r.x, r.y, foot, true);
}

fn vox_way_one(base: u32, vi: u32, p: vec3f) -> f32 {
  let vs = vox_slot(base, vi);
  let vk = cl_config(vs + 3u);
  let vat = bitcast<vec4u>(cl_config(vs + 4u));
  let room = 0.75 * vk.x + 0.05;
  puffAsked = 0u;
  let rd = vox_read(base, vi, p);
  puffAsked = 1u;
  if (rd.hit) { return mix(max(-rd.depth - room, 0.0), rd.dry, f32(vk.w > 0.0)); }
  let z = cl_height(base, p);
  let over = z - f32(vat.w - 1u) * vk.x;
  let q = vox_proj(base, vi, p);
  if (q.z < 0.9) { return 50.0; }
  let xy = vox_xy(base, q);
  let outside = max(abs(xy.x), abs(xy.y)) - vk.y + vk.x;
  return max(max(over, outside), mix(0.02, 0.5 * vk.x, vk.w));
}

// source: OURS, a block that holds densities, and not ways to a face, is walked by its own cells; zero for the others
fn vox_dense_km(base: u32) -> f32 {
  let vk = cl_config(vox_slot(base, 0u) + 3u);
  return vk.x * min(vk.w, 1.0);
}
// source: puffs.ts ALBEDO, how much of the light that meets what was burnt goes on, in the bands of the air; the other kinds of block hold nothing burnt, and what is read for them counts for nought
fn puff_albedo(base: u32) -> vec4f {
  let slot = vox_slot(base, 0u);
  return cl_config(slot + 4u * u32(cl_config(slot + 3u).w == PUFF_KIND));
}
fn vox_reach(base: u32, p: vec3f) -> f32 {
  let slot = vox_slot(base, 0u);
  return puff_reach(slot, p);
}

// source: terrain/patterns/steam.ts, the churn of steam finer than the cells of a block
fn vox_wisps(base: u32, vi: u32, p: vec3f, foot: f32) -> f32 {
  let body = cl_on_body(base, p);
  let rot = vec3f(0.8 * body.x + 0.6 * body.y, 0.8 * body.y - 0.6 * body.x, body.z);
  let slot = vox_slot(base, vi);
  var size = 3.4 * cl_config(slot + 3u).x;
  var share = 0.55;
  var sum = 0.0;
  for (var o = 0u; o < 4u * u32(cl_config(slot + 3u).w != PUFF_KIND); o++) {
    let turns = cl_config(slot + 5u + o);
    sum += clamp((size / foot - 2.0) / 2.4, 0.0, 1.0) * share * 3.0 * cl_billow(base, turns.xyz + rot * turns.w).x;
    size /= 2.05;
    share *= 0.7;
  }
  return max(0.0, 1.0 + sum);
}

fn vox_way(base: u32, p: vec3f) -> f32 {
  let nv = cl_counts(base).y;
  var best = 1e9;
  for (var i = 0u; i < nv; i++) {
    best = min(best, vox_way_one(base, i, p));
  }
  return best;
}

struct VoxExt {
  burnt: f32,
  ext: f32,
  way: f32,
  hit: bool,
}

fn vox_ext_one(base: u32, vi: u32, p: vec3f, foot: f32) -> VoxExt {
  puffFootKm = foot;
  let rd = vox_read(base, vi, p);
  if (!rd.hit) { return VoxExt(0.0, 0.0, 0.0, false); }
  let vs = vox_slot(base, vi);
  if (cl_config(vs + 3u).w > 0.0) {
    return VoxExt(rd.base * f32(cl_config(vs + 3u).w == PUFF_KIND), rd.depth * vox_wisps(base, vi, p, foot), rd.dry, true);
  }
  let c = cl_config(vs + 3u).x;
  let room = 0.75 * c + 0.05;
  if (rd.depth < -room) { return VoxExt(0.0, 0.0, -rd.depth - room, true); }
  let z = cl_height(base, p);
  let hz = z - rd.base;
  let body = cl_on_body(base, p);
  let rot = vec3f(0.8 * body.x + 0.6 * body.y, 0.8 * body.y - 0.6 * body.x, body.z);
  var l = 3.4 * c;
  var t = 0.0;
  var lost = 0.0;
  var lumps = 0.0;
  var all = 1e-9;
  let calm = cl_sm(0.0, 0.25, hz);
  var fray = 0.0;
  let ice = cl_sm(8.0, 11.0, z);
  let dry = max(rd.dry, 0.55 * ice);
  for (var o = 0u; o < 10u; o++) {
    let k = clamp((l / foot - 2.0) / 2.4, 0.0, 1.0);
    let a = 0.36 * l;
    all += a * a;
    if (k > 0.0) {
      // source: OURS, lumps finer than the seven kept sizes halve the last of them, which the block of billows repeats without a seam
      let pf = cl_config(vs + 5u + min(o, 6u)) * f32(1u << (max(o, 6u) - 6u));
      let b = cl_billow(base, pf.xyz + rot * pf.w);
      t += k * a * (b.x - 0.02) * 3.0;
      lumps += k * a * b.x;
      let m = o % 3u;
      let comp = b[m + 1u];
      fray += k * a * comp;
    } else {
      lost += a * a;
    }
    l /= 2.05;
    if (l < 0.0015) { break; }
  }
  let g = rd.depth + t * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray - 1.5 * dry * dry * max(c, 0.05);
  let soft = min(0.002 + 0.35 * foot + 0.5 * sqrt(lost) + 0.4 * dry * max(c, 0.05) * sqrt(lost / all), 0.6);
  let e0 = cl_sm(-0.7 * soft, soft, g) * cl_sm(-0.01, 0.05, hz + 0.06 * clamp(t / max(c, 0.02), -1.0, 1.0));
  // source: Baker, Corbin & Latham (1980), air mixed into a cloud dries whole filaments of it and leaves the drops between them: the water a drying cloud has left stands in torn parts, not in an even haze
  let left = 1.0 - (1.0 - (1.0 - cl_sm(0.42, 0.72, dry)) * (1.0 - 0.96 * cl_sm(0.0, 0.85, dry))) * (1.0 - ice);
  let whole = sqrt(left);
  let torn = cl_torn(whole, cl_cdf(lumps / (0.165 * sqrt(all))), sqrt(lost / all));
  let w = 22.0 + 112.0 * pow(cl_sm(0.0, 1.5, hz), 0.55);
  let heart = 0.70 + 0.30 * cl_sm(0.0, 0.25, g);
  let ext = e0 * torn * whole * min(w * heart, 140.0);
  return VoxExt(0.0, ext, 0.0, true);
}
