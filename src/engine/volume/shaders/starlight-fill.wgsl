// Starlight on dust, the fill (spectrum/DESIGN.md 13; host: engine/volume/starlight.ts).
// Once per scene version, for each galaxy, on a table in its own frame
// (log radius x arm phase x height above the dust plane in units of the dust
// layer's height): the light of every star of the scene arriving there through
// the mean dust of every galaxy, for four age groups of unit light and four
// dust opacities, as its mean and its first and second direction moments.
// The camera and the displayed bands play no part.
// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl

@group(0) @binding(0) var<uniform> clips: array<DustClip, 4>;
@group(0) @binding(1) var<storage, read> peak: array<u32>;   // declared for stellar-field.wgsl; unread
@group(0) @binding(2) var<uniform> sf: SfFill;
@group(0) @binding(3) var<uniform> job: vec4u;               // first cell, receiver galaxy, scattering order, _; bake: first ring, galaxy, first azimuth, clouds
@group(0) @binding(4) var<storage, read> gas_rows: array<vec4f>;
@group(0) @binding(5) var t_gas: texture_2d_array<f32>;
@group(0) @binding(6) var s_wrap_v: sampler;                 // x clamps, y repeats
@group(0) @binding(7) var out_dust: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var out_stars: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var t_dust: texture_3d<f32>;           // tau_V per unit, height coordinate, arm phase
@group(0) @binding(10) var t_stars: texture_3d<f32>;         // density of each group's unit light
@group(0) @binding(11) var s_wrap_u: sampler;                // x repeats, y and z clamp
@group(0) @binding(12) var<storage, read_write> moments: array<u32>;
@group(0) @binding(13) var out_source: texture_storage_3d<rgba16float, write>;
@group(0) @binding(14) var t_source: texture_3d<f32>;        // light scattered per unit tau_V, per group; opacities stacked in z

@group(0) @binding(15) var<storage, read> young: array<vec2f>; // the young stars' light per unit area on the grid's rings (young-map.ts)

@group(0) @binding(16) var<storage, read> layers: array<vec4f>; // where they stand (makers/galaxy/physics/stellar-layers.ts), one row of azimuths a ring

@group(0) @binding(17) var<storage, read> clouds: array<vec4f>; // the galaxy's clouds (gas-maps.ts packClouds), job.w of them, 4 rows each

// #import ./starlight-table.wgsl

struct SfFill {
  // Each population's share of its age group's light, per galaxy (8 each).
  share: array<vec4f, 8>,
  // Galaxy s in the frame of galaxy r: rows of the affine map, 3 x 4 x 4 (r major); w of each is the offset.
  relative: array<vec4f, 48>,
  // Length of galaxy s per length of galaxy r, by r.
  ratio: array<vec4f, 4>,
  systems: vec4u,
  // Where each galaxy's gas lies: its layer of the maps and of gas_rows.
  gas_at: vec4u,
}
// One galaxy's gas parameters (makers/galaxy/physics/dust/gas-rows.ts).
// rows of GAS_PARAM: written by tools/rows/write.mjs, do not edit
const GAS_PARAM_ROWS: u32 = 133u;
const GAS_PARAM_GEOM: u32 = 0u;  // rMin, lnSpan, nR, nPhi
const GAS_PARAM_BUBBLE0: u32 = 1u;  // x, y, z, radius
const GAS_PARAM_BUBBLE1: u32 = 2u;  // north, south, shell, on
const GAS_PARAM_MISC: u32 = 3u;  // lifted, driving, digHeight, digShare
const GAS_PARAM_PROFILE: u32 = 4u;  // 128 rows
const GAS_PARAM_CLOUDS: u32 = 132u;  // count, halpha, warm, near
// end of the rows of GAS_PARAM

// The grid the rays read: azimuth, log radius, height.
const SFB: vec3f = vec3f(256.0, 128.0, 64.0);
const SFB_R0: f32 = 0.0106;
const SFB_LN: f32 = 7.2154;     // to radius 14.4
const SFB_H: f32 = 0.0317;
fn sfb_height(k: f32) -> f32 { let q = 2.0 * (k + 0.5) / SFB.z - 1.0; return SFB_H * q / (1.0 - abs(q)); }

fn sf_gas_row(sys: u32, u: f32, k: u32) -> vec4f {
  let x = clamp(u * 64.0 - 0.5, 0.0, 63.0);
  let i = min(u32(x), 62u);
  let r = sf.gas_at[sys] * GAS_PARAM_ROWS + GAS_PARAM_PROFILE + k;
  return mix(gas_rows[r + 2u * i], gas_rows[r + 2u * i + 2u], x - f32(i));
}
fn sf_layer(d: f32, h: f32) -> f32 {
  let rate = 1.813799364 / max(h, 1e-9);
  let e = exp(-abs(d) * rate);
  return rate * e / ((1.0 + e) * (1.0 + e));
}

// Dust of the clouds that stand outside the gas map, averaged over a cell of the grid: each Gaussian widened by
// half a cell each way, which keeps its mass (the cells' sum of it within 2 %).
fn cloud_mean(p: vec3f, away: vec2f, cell: vec3f) -> f32 {
  let w = 0.25 * cell * cell;
  var sum = 0.0;
  for (var c = 0u; c < job.w; c++) {
    let at = clouds[4u * c];
    let d = p - at.xyz;
    let A = clouds[4u * c + 1u]; let B = clouds[4u * c + 2u]; let C = clouds[4u * c + 3u];
    let wide = max(A.w, max(B.w, C.w));
    if (dot(d, d) > 25.0 * (wide * wide + max(w.x, max(w.y, w.z)))) { continue; }
    let across = vec3f(-away.y, away.x, 0.0);
    let v = mat3x3f(A.xyz * (A.w * A.w * A.x) + B.xyz * (B.w * B.w * B.x) + C.xyz * (C.w * C.w * C.x) + vec3f(away, 0.0) * (w.x * away.x) + across * (w.y * across.x),
      A.xyz * (A.w * A.w * A.y) + B.xyz * (B.w * B.w * B.y) + C.xyz * (C.w * C.w * C.y) + vec3f(away, 0.0) * (w.x * away.y) + across * (w.y * across.y),
      A.xyz * (A.w * A.w * A.z) + B.xyz * (B.w * B.w * B.z) + C.xyz * (C.w * C.w * C.z) + vec3f(0.0, 0.0, w.z));
    let k = cross(v[1], v[2]);
    let det = dot(v[0], k);
    let q = (d.x * dot(k, d) + d.y * dot(cross(v[2], v[0]), d) + d.z * dot(cross(v[0], v[1]), d)) / det;
    sum += at.w * exp(-0.5 * q) / (15.74960995 * sqrt(det));
  }
  return sum;
}

// One column of the grid: the smooth and the clumped dust at its mean
// (density.ts dustPhases), and the four age groups' light.
@compute @workgroup_size(8, 8)
fn bake(@builtin(global_invocation_id) id: vec3u) {
  let g = vec3u(id.x + job.z, id.y + job.x, job.y);
  if (g.x >= u32(SFB.x) || g.y >= u32(SFB.y)) { return; }
  let sys = g.z;
  stellar_sys = sys;
  let r = SFB_R0 * exp(SFB_LN * (f32(g.y) + 0.5) / SFB.y);
  let a = (f32(g.x) + 0.5) * 6.283185307 / SFB.x;
  let xy = r * vec2f(cos(a), sin(a));
  let voxel = r * max(SFB_LN / SFB.y, 6.283185307 / SFB.x);
  let q = sf.gas_at[sys] * GAS_PARAM_ROWS;
  let geom = gas_rows[q];
  let u = log(r / geom.x) / geom.y;
  let row = sf_gas_row(sys, u, 0u);
  let turns = (a - row.w) / 6.283185307;
  let uv = vec2f(u, turns - floor(turns));
  let n = f32(textureDimensions(t_gas).x);
  let lod = max(log2(n * 6.283185307 / SFB.x / 6.283185307), 0.0);
  let map = textureSampleLevel(t_gas, s_wrap_v, uv, i32(2u * sf.gas_at[sys]), lod);
  let aux = textureSampleLevel(t_gas, s_wrap_v, uv, i32(2u * sf.gas_at[sys] + 1u), lod);
  let edge = clamp((1.0 - u) * geom.z, 0.0, 1.0);
  let lifted = gas_rows[q + GAS_PARAM_MISC].x;
  let bc = gas_rows[q + GAS_PARAM_BUBBLE0];
  let bs = gas_rows[q + GAS_PARAM_BUBBLE1];
  let old = stellar_disc_surface(xy, voxel);
  let surf = vec4f(old.x, young[(sys*u32(SFB.y) + g.y)*u32(SFB.x) + g.x], old.y);
  let share0 = sf.share[2u * sys];
  let share1 = sf.share[2u * sys + 1u];
  for (var k = 0u; k < u32(SFB.z); k++) {
    let z = sfb_height(f32(k));
    let half_q = 1.0 / SFB.z;
    let qk = abs(2.0 * (f32(k) + 0.5) / SFB.z - 1.0);
    // The last cell has no upper end: no cell averages in the plane from far above it.
    let dz = min(2.0 * half_q * SFB_H / ((1.0 - qk) * (1.0 - qk)), max(0.5 * abs(z), 2e-3));
    let d = z - aux.x;
    var rho = (map.x + aux.w) * sf_layer(d, row.x) + map.y * sf_layer(d, row.y) + map.z * sf_layer(d, row.z)
      + map.w * exp(-abs(d) / lifted) / (2.0 * lifted);
    if (bs.w > 0.0) {
      // The Local Bubble (density.ts bubble).
      let b = vec3f(xy, z) - bc.xyz;
      let e = length(vec2f(length(b.xy) / bc.w, b.z / select(bs.y, bs.x, b.z > 0.0)));
      let off = length(b) * (1.0 - 1.0 / max(e, 1e-6));
      rho *= smoothstep(0.0, 1.0, 0.5 + off / bs.z);
    }
    rho += cloud_mean(vec3f(xy, z), vec2f(cos(a), sin(a)), vec3f(r * SFB_LN / SFB.y, r * 6.283185307 / SFB.x, dz));
    let h = SF_HEIGHTS * row.x;
    let p = vec3f(xy, z);
    let lay = layers[(sys*u32(SFB.y) + g.y)*u32(SFB.x) + g.x];
    let disc = disc_density(p, dz, surf, lay, lay.xzxz);
    let stars = vec4f(
      dot(disc.young.xy, vec2f(share1.y, share1.w)),
      disc.old * share0.w + disc.young.z * share1.z,
      disc.thick * share1.x,
      dot(share0.xyz, vec3f(bulge_density(p, voxel, dz), halo_density(p, voxel), bar_density(p, dz))));
    let cell = vec3u(g.xy, k + sys * u32(SFB.z));
    textureStore(out_dust, cell, vec4f(min(rho * edge, 60000.0), sf_height(d, h), row.w, 0.0));
    textureStore(out_stars, cell, min(stars * SF_STAR_SCALE, vec4f(60000.0)));
  }
}
const SF_STAR_SCALE: f32 = 0.0625;

struct SfSample { rho: f32, stars: vec4f }
fn sf_grid(sys: u32, p: vec3f) -> vec3f {
  let u = (0.5 * log(max(dot(p.xy, p.xy), 1e-12)) - log(SFB_R0)) / SFB_LN;
  let w = clamp(0.5 * (p.z / (abs(p.z) + SFB_H) + 1.0), 0.5 / SFB.z, 1.0 - 0.5 / SFB.z);
  return vec3f(atan2(p.y, p.x) / 6.283185307, u, (w + f32(sys)) / f32(sf.systems.x));
}
fn sf_inside(p: vec3f) -> bool { return dot(p.xy, p.xy) < 207.0 && abs(p.z) < 2.0; }

// Directions packed towards the galaxy's centre, in height and in azimuth:
// `toward` its azimuth and the sine of its elevation. The plane lies close to
// it for all but the highest cells.
struct SfDir { d: vec3f, w: f32 }
const SF_PACK: f32 = 27.2899172;   // sinh(4)
fn sf_dir(i: u32, j: u32, n: vec2u, toward: vec2f) -> SfDir {
  let lo = asinh((1.0 + toward.y) * SF_PACK);
  let hi = asinh((1.0 - toward.y) * SF_PACK);
  let t = mix(-lo, hi, (f32(i) + 0.5) / f32(n.x));
  let mu = toward.y + sinh(t) / SF_PACK;
  let f = 4.0 * (2.0 * (f32(j) + select(0.75, 0.25, (i & 1u) == 1u)) / f32(n.y) - 1.0);
  let a = toward.x + 3.141592654 * sinh(f) / SF_PACK;
  let w = cosh(t) / SF_PACK * (lo + hi) / f32(n.x) * 3.141592654 * cosh(f) / SF_PACK * 8.0 / f32(n.y);
  let s = sqrt(max(1.0 - mu * mu, 0.0));
  return SfDir(vec3f(s * cos(a), s * sin(a), mu), w);
}
// Mean attenuation of light made evenly across a step of depth x.
fn sf_self(x: vec4f) -> vec4f { return select((vec4f(1.0) - exp(-x)) / max(x, vec4f(1e-4)), vec4f(1.0) - 0.5 * x, x < vec4f(1e-3)); }

fn sf_position(c: vec3u, sys: u32) -> vec3f {
  let geom = gas_rows[sf.gas_at[sys] * GAS_PARAM_ROWS];
  let r = SF_R0 * exp(SF_LN * (f32(c.y) + 0.5) / SF_DIM.y);
  let u = log(r / geom.x) / geom.y;
  let row = sf_gas_row(sys, u, 0u);
  let v = (f32(c.x) + 0.5) / SF_DIM.x;
  let a = row.w + v * 6.283185307;
  let z0 = textureSampleLevel(t_gas, s_wrap_v, vec2f(u, v), i32(2u * sf.gas_at[sys] + 1u), 1.0).x;
  let q = 2.0 * (f32(c.z) + 0.5) / SF_DIM.z - 1.0;
  return vec3f(r * cos(a), r * sin(a), z0 + sf_height_at(q, SF_HEIGHTS * row.x));
}

@compute @workgroup_size(64)
fn gather(@builtin(global_invocation_id) id: vec3u) {
  let cells = vec3u(SF_DIM);
  let cell = job.x + id.x;
  if (cell >= cells.x * cells.y * cells.z) { return; }
  let c = vec3u(cell % cells.x, (cell / cells.x) % cells.y, cell / (cells.x * cells.y));
  let sys = job.y;
  let order = job.z;
  let p0 = sf_position(c, sys);
  let toward = vec2f(atan2(-p0.y, -p0.x), -p0.z / length(p0));
  // Scattered light comes from the dust itself and is smooth: fewer rays do.
  let nd = select(vec2u(8u, 8u), vec2u(16u, 12u), order == 0u);
  let ns = select(16u, 64u, order == 0u);
  let first = select(3e-3, 2e-3, order == 0u);
  // Light that has scattered travels with the similarity-scaled opacity.
  let k = select(SF_K * (vec4f(1.0) - SF_ALBEDO * SF_G), SF_K, order == 0u);
  let mean_scale = 1.0 / f32(sf.systems.x);
  var sum: array<array<vec4f, 9>, 4>;   // [group][moment], opacities in the vector
  for (var i = 0u; i < nd.x; i++) {
    for (var j = 0u; j < nd.y; j++) {
      let dir = sf_dir(i, j, nd, toward);
      var light = array<vec4f, 4>(); // given its value: see tests/unit/loop-variables.test.ts
      var tau = 0.0;
      // Steps in proportion to the distance from here; for the stars also to
      // that from the centre of the galaxy, whose bulge is a cusp.
      let near = max(-dot(p0, dir.d), 0.0);
      let miss = max(dot(p0, p0) - near * near, 9e-4);
      var s0 = 0.0;
      for (var n = 0u; n <= ns; n++) {
        var ds = first;
        if (n > 0u) {
          if (order == 0u) {
            ds = 0.5 * min(s0, sqrt((s0 - near) * (s0 - near) + miss));
            if (s0 < near) { let u = s0 + ds - near; ds = min(ds, 0.5 * sqrt(u * u + miss)); }
          } else { ds = 0.6793 * s0; }   // 16 steps to 12 units
        }
        let p = p0 + dir.d * (s0 + 0.5 * ds);
        var rho = 0.0;
        var stars = vec4f(0.0);
        var made = mat4x4f();
        for (var o = 0u; o < sf.systems.x; o++) {
          var q = p;
          var f = 1.0;
          if (o != sys) {
            let m = 12u * sys + 3u * o;
            let hp = vec4f(p, 1.0);
            q = vec3f(dot(sf.relative[m], hp), dot(sf.relative[m + 1u], hp), dot(sf.relative[m + 2u], hp));
            f = sf.ratio[sys][o];
          }
          if (!sf_inside(q)) { continue; }
          let uvw = sf_grid(o, q);
          let dust = textureSampleLevel(t_dust, s_wrap_u, uvw, 0.0);
          rho += dust.x * f;
          if (order == 0u) {
            stars += textureSampleLevel(t_stars, s_wrap_u, uvw, 0.0) * (f * f * f / SF_STAR_SCALE);
          } else if (dust.x * f * ds > 1e-7) {
            let src = sf_table_uvw(q.xy, dust.z, dust.y);
            for (var b = 0u; b < 4u; b++) {
              let z = (src.z + f32(b)) * 0.25;
              made[b] += textureSampleLevel(t_source, s_wrap_u, vec3f(src.xy, (z + f32(o)) * mean_scale), 0.0) * (dust.x * f * f * f);
            }
          }
        }
        let dt = rho * ds;
        let e = exp(-k * tau) * sf_self(k * dt) * ds;
        if (order == 0u) {
          for (var g = 0u; g < 4u; g++) { light[g] += stars[g] * e; }
        } else {
          for (var g = 0u; g < 4u; g++) { light[g] += vec4f(made[0][g], made[1][g], made[2][g], made[3][g]) * e; }
        }
        tau += dt;
        s0 += ds;
        if (s0 > 12.0) { break; }
      }
      let y = sf_moments(dir.d);
      for (var g = 0u; g < 4u; g++) {
        let l = light[g] * dir.w;
        for (var m = 0u; m < 9u; m++) { sum[g][m] += l * y[m]; }
      }
    }
  }
  // The next order's source: light scattered per unit of dust depth, summed
  // over directions. The last order stands for the ones after it too.
  var tail: array<vec4f, 4>;
  for (var g = 0u; g < 4u; g++) {
    tail[g] = vec4f(1.0);
    if (order == 2u) {
      let before = vec4f(sf_source_at(c, sys, g, 0u), sf_source_at(c, sys, g, 1u), sf_source_at(c, sys, g, 2u), sf_source_at(c, sys, g, 3u));
      let now = SF_K * SF_ALBEDO * (vec4f(1.0) - SF_G) * sum[g][0] / 12.566370614;
      tail[g] = vec4f(1.0) / (vec4f(1.0) - min(now / max(before, vec4f(1e-20)), vec4f(0.6)));
    }
  }
  let keep = select(SF_K * SF_ALBEDO * (vec4f(1.0) - SF_G), SF_K * SF_ALBEDO, order == 0u) / 12.566370614;
  if (order < 2u) {
    for (var b = 0u; b < 4u; b++) {
      let v = vec4f(sum[0][0][b], sum[1][0][b], sum[2][0][b], sum[3][0][b]) * keep[b];
      textureStore(out_source, vec3u(c.xy, c.z + (b + 4u * sys) * cells.z), v);
    }
  }
  let base = (sys * cells.x * cells.y * cells.z + cell) * SF_WORDS;
  for (var e = 0u; e < SF_WORDS; e++) {
    var v: vec2f;
    for (var h = 0u; h < 2u; h++) {
      let i = 2u * e + h;            // [opacity][group][moment]
      let b = i / 36u;
      let g = (i / 9u) % 4u;
      v[h] = sum[g][i % 9u][b] * tail[g][b];
    }
    if (order > 0u) { v += unpack2x16float(moments[base + e]); }
    moments[base + e] = pack2x16float(clamp(v, vec2f(-65000.0), vec2f(65000.0)));
  }
}
fn sf_source_at(c: vec3u, sys: u32, g: u32, b: u32) -> f32 {
  return textureLoad(t_source, vec3u(c.xy, c.z + (b + 4u * sys) * u32(SF_DIM.z)), 0)[g];
}

// The mean dust around each compact H II region (tau_V per unit) and the height
// of its layer: how much of its stars' light its own surroundings take (the
// march draws that glow).
@group(0) @binding(15) var<storage, read> regions: array<vec4f>;   // centre in its galaxy's frame, w the galaxy
@group(0) @binding(16) var<storage, read_write> surroundings: array<vec2f>;
@compute @workgroup_size(64)
fn dust_at(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= arrayLength(&regions)) { return; }
  let q = regions[id.x];
  let sys = u32(q.w);
  let geom = gas_rows[sf.gas_at[sys] * GAS_PARAM_ROWS];
  let h = sf_gas_row(sys, log(max(length(q.xy), 1e-9) / geom.x) / geom.y, 0u).x;
  surroundings[id.x] = vec2f(textureSampleLevel(t_dust, s_wrap_u, sf_grid(sys, q.xyz), 0.0).x, h);
}
