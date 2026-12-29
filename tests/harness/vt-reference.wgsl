// Test-only brute-force reference march (BRICKS.md section 10, R1).
// The tau_V column along each ray from the field contracts directly, with no
// bricks: dust_phases from the gas maps (bubble factor off; the Local Bubble
// is applied once as the cavity, as the tree's cavity prim does), the clumped
// mean, GAMER at the ray footprint, the solar plane-parallel layer blended in
// near the Sun exactly as the live march does, the local named clouds as
// closed-form screens (live dv_cloud_hits maths), the gas-map named clouds as
// closed-form Gaussian columns, and the halo (live halo_density with the wisp
// texture at its mean).
// Never imported by the renderer. Hosted by tests/harness/vt-reference.ts.
// #import ../../src/shaders/photometric/dust-field.wgsl
// #import ../../src/shaders/photometric/dust-density.wgsl

struct RefRay { o: vec4f, d: vec4f, f: vec4f }   // o.w t0, d.w t1 (unit d); f.x footprint per unit distance, f.y steps
@group(0) @binding(0) var<uniform> u_dust_field: DustFieldParams;
@group(0) @binding(1) var<uniform> u_gas: GasMapParams;
@group(0) @binding(2) var t_map: texture_2d<f32>;
@group(0) @binding(3) var t_aux: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> r_clouds: array<vec4f>;
@group(0) @binding(5) var t_lut: texture_3d<f32>;
@group(0) @binding(6) var s_lut: sampler;
// [0..3] shear table, [4] (winding, shear radius, wisp mean factor, local cloud count),
// [5] cfg0, [6] ambient_cfg, [7] agn_cone, [8] x calm loss, w halo extent, [9..10] cav, [11..13] solar, [14..] local clouds (4 rows each)
@group(0) @binding(7) var<storage, read> r_cfg: array<vec4f>;
@group(0) @binding(8) var<storage, read> r_rays: array<RefRay>;
@group(0) @binding(9) var<storage, read_write> r_out: array<vec4f>;   // tau: disc field, halo, named clouds as prims (with detail), named clouds closed form (no detail)

fn gas_map(i: vec2i) -> vec4f { return textureLoad(t_map, i, 0); }
fn gas_aux(i: vec2i) -> vec4f { return textureLoad(t_aux, i, 0); }
fn gas_cloud(i: i32) -> vec4f { return r_clouds[i]; }
fn dust_mid(mid: f32) -> f32 { return mid; }
fn dust_rise() -> f32 { return 0.0; }
fn dust_tile(uvw: vec3f, lod: f32) -> vec4f { return textureSampleLevel(t_lut, s_lut, uvw, lod); }
// Anchored at the galaxy centre (vt-reference.ts adds dust_anchor): rays are in galaxy coordinates.
fn dust_shear(r: f32, dr: f32) -> vec2f {
  let cfg = r_cfg[4];
  let u = clamp(15. * sqrt(r / max(cfg.y, 1e-6)), 0., 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = r_cfg[i / 4u][i % 4u];
  let b = r_cfg[j / 4u][j % 4u];
  return vec2f(cfg.x * (mix(a, b, u - f32(i)) - r_cfg[0].x), .5 * u * abs(b - a));
}

// Calm shares of the gas phases: vt-sample.wgsl vt_phase_phi and VtGasDirect.calm.
fn ref_phase(phi: vec2f, calm: f32) -> vec4f { return vec4f(phi.x, phi.x, mix(phi.x, phi.y, calm), phi.x); }
fn ref_calm(p: vec3f) -> f32 {
  let u = log(max(length(p.xy), 1e-9) / u_gas.geom.x) / u_gas.geom.y;
  let turns = (atan2(p.y, p.x) - gas_row(u, 0).w) / 6.283185307;
  let edge = clamp((1.0 - u) * u_gas.geom.z, 0.0, 1.0);
  return 0.81 * exp(-r_cfg[8].x * gas_bilinear_aux(u, turns - floor(turns)).z * edge);
}

// dust-volume-common.wgsl dv_cavity with the live clip.cav rows.
fn ref_cavity(p: vec3f) -> f32 {
  let c = r_cfg[9];
  let h = r_cfg[10];
  if (h.y >= 1.0) { return 1.0; }
  let d = p - c.xyz;
  if (h.w > 0.) {
    let r = length(vec2f(length(d.xy) / c.w, d.z / select(h.z, h.x, d.z > 0.)));
    if (r == 0.0) { return 0.0; }
    let offset = length(d) * (1.0 - 1.0 / r);
    let half_width = 0.5 * c.w * h.w;
    return smoothstep(-half_width, half_width, offset);
  }
  let q = sqrt(dot(d.xy, d.xy) / (c.w * c.w) + d.z * d.z / (h.x * h.x));
  return mix(h.y, 1.0, smoothstep(0.8, 1.2, q));
}

// dust-volume-deposit.wgsl halo_density with the wisp factor at its mean.
fn ref_halo(p: vec3f) -> f32 {
  let amb = r_cfg[6];
  let d = p - amb.xyz;
  let agn = amb.w;
  let ext = vec3f(vec2f(max(r_cfg[8].w, 4.8)), 1.15 + 1.10 * smoothstep(0., .04, agn));
  let q = d / ext;
  if (dot(q, q) >= 1.) { return 0.; }
  let r = max(length(d), .001);
  let cone_c = r_cfg[7];
  let axis = abs(dot(d / r, cone_c.xyz));
  let edge = cone_c.w;
  let cone = smoothstep(edge - .12, min(edge + .08, .995), axis);
  let k = .085 * r_cfg[5].w * exp(-length(d.xy) / 1.95 - abs(d.z) / .78) + .22 * agn * cone * exp(-r / 2.4);
  return k * r_cfg[4].z;
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&r_rays)) { return; }
  let ray = r_rays[i];
  let o = ray.o.xyz;
  let dir = ray.d.xyz;
  let pix = ray.f.x;
  let n = u32(ray.f.y);
  let t0 = max(ray.o.w, 1e-7);
  let t1 = ray.d.w;
  let span = log(t1 / t0);
  let solar_on = r_cfg[13].y > 0.0;
  let cav0 = r_cfg[9];
  let radius = cav0.w;
  var disc = 0.0;
  var halo = 0.0;
  for (var k = 0u; k < n; k++) {
    let ta = t0 * exp(span * f32(k) / f32(n));
    let tb = t0 * exp(span * f32(k + 1u) / f32(n));
    let ds = tb - ta;
    let t = 0.5 * (ta + tb);
    let p = o + t * dir;
    let fp = t * pix;
    halo += ref_halo(p) * ds;
    let ph = dust_phases(p);
    let field = ph.rho.x + ph.rho.y + ph.rho.z + ph.rho.w + ph.clumped;
    var blend = 0.0;
    var diffuse = vec4f(0.0);
    if (solar_on && distance(p.xy, cav0.xy) < 2.0 * radius) {
      blend = 1.0 - smoothstep(radius, 2.0 * radius, distance(p.xy, cav0.xy));
      let z = abs(p.z - r_cfg[13].x) * r_cfg[12];
      let e = exp(-1.813799364 * z.xyz);
      let profile = 4.0 * e / ((1.0 + e) * (1.0 + e));
      diffuse = r_cfg[11] * vec4f(profile, exp(-z.w));
    }
    if (field <= 0.0 && all(diffuse <= vec4f(0.0))) { continue; }
    let cavity = ref_cavity(p);
    if (cavity == 0.0) { continue; }
    let wall = select(1e20, max(fp, radius * r_cfg[10].w), blend > 0.);
    let pair = dust_pair(dust_point(p, ph.height), vec2f(fp, wall));
    let calm = ref_calm(p);
    var density = dot(ph.rho, ref_phase(pair.xz, calm)) + ph.clumped * pair.x;
    if (blend > 0.0) {
      density = mix(density, dot(diffuse, ref_phase(pair.xz / max(vec2f(1e-3), pair.yw), calm)), blend);
    }
    disc += density * cavity * ds;
  }
  // The same gas-map named clouds as BRICKS 4.5 prims (live dv_cloud_hits maths):
  // closed-form column at closest approach, times the GAMER detail below a 2 deg
  // beam from the Sun (like-for-like with the tree's vt_prims).
  var local = 0.0;
  let ngd = i32(u_gas.clouds.x);
  for (var c = 0; c < ngd; c++) {
    let cen = gas_cloud(4 * c);
    var m: mat3x3<f32>;
    var sprod = 1.0;
    var smax = 0.0;
    for (var k = 0; k < 3; k++) {
      let ax = gas_cloud(4 * c + 1 + k);
      m[k] = ax.xyz / ax.w;
      sprod *= ax.w;
      smax = max(smax, ax.w);
    }
    let u0 = vec3f(dot(o - cen.xyz, m[0]), dot(o - cen.xyz, m[1]), dot(o - cen.xyz, m[2]));
    let v = vec3f(dot(dir, m[0]), dot(dir, m[1]), dot(dir, m[2]));
    let vv = max(dot(v, v), 1e-30);
    let ts = -dot(u0, v) / vv;
    let wq = u0 + ts * v;
    let q = dot(wq, wq);
    if (q > 30.0 || ts < t0 || ts >= t1) { continue; }
    let p = o + ts * dir;
    let fine = max(ts * pix, 0.02 * smax);
    // Rays start at the Sun (sunRays); prims.ts measures the beam from SUN_POSITION when the cavity is on.
    let beam = select(1e20, tan(radians(2.0)) * distance(cen.xyz, o), r_cfg[9].w > 0.0);
    let coarse = max(fine, min(2.0 * smax, beam));
    var detail = 0.0;
    for (var i = -1; i <= 1; i++) {
      let at = p + f32(i) * 1.2247449 / sqrt(vv) * dir;
      let pair = dust_pair(dust_point(at, at.z - cen.z), vec2f(fine, coarse));
      detail += pair.x / max(pair.y, 1e-3) / 3.0;
    }
    local += cen.w / (6.283185307 * sprod) * exp(-0.5 * q) / sqrt(vv) * detail;
  }
  // Gas-map named clouds (dust_clouds): Gaussian ellipsoids broadened by
  // the footprint, integrated in closed form over the forward ray.
  var named = 0.0;
  let ng = i32(u_gas.clouds.x);
  for (var c = 0; c < ng; c++) {
    let cen = gas_cloud(4 * c);
    let d0 = o - cen.xyz;
    let ts0 = max(-dot(d0, dir), 0.0);
    let fp = ts0 * pix;
    let f2 = fp * fp;
    var a = 0.0;
    var b = 0.0;
    var cst = 0.0;
    var det = 1.0;
    for (var k = 1; k <= 3; k++) {
      let ax = gas_cloud(4 * c + k);
      let s2 = ax.w * ax.w + f2;
      let xu = dot(dir, ax.xyz);
      let xd = dot(d0, ax.xyz);
      a += xu * xu / s2;
      b += xu * xd / s2;
      cst += xd * xd / s2;
      det *= s2;
    }
    let qmin = max(cst - b * b / a, 0.0);
    if (qmin > 60.0) { continue; }
    let s_star = -b / a;
    // Forward fraction of the Gaussian along the ray (s >= t0).
    let z = (t0 - s_star) * sqrt(0.5 * a);
    let fwd = 0.5 * (1.0 - sign(z) * sqrt(1.0 - exp(-z * z * (1.2732395 + 0.147 * z * z) / (1.0 + 0.147 * z * z))));
    named += cen.w * exp(-0.5 * qmin) / (15.749609945 * sqrt(det)) * sqrt(6.283185307 / a) * fwd;
  }
  r_out[i] = vec4f(disc, halo, local, named);
}
