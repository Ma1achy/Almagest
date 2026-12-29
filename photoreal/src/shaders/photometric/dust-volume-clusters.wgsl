// #import ./splat-types.wgsl

// Compact complexes (volume/cluster.ts) drawn on the reconstruction's grid
// instead of hit by march rays. Most are smaller than a texel, so one ray
// per texel, let alone one per 2 x 2, finds them in some frames and not in
// others. Here each is its ellipsoid's exact projected Gaussian, widened by
// the texel's own footprint at constant flux, behind the column the march
// reconstructed in front of it. Same light, same units as the march's hit.

struct Cluster {
  centre: vec4f, // xyz world, w = normalisation of the chord
  m0: vec4f,     // rows of (axes / sigma), world; m0.w = catalogue index
  m1: vec4f,
  m2: vec4f,
}
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<storage, read> clusters: array<Cluster>;
@group(0) @binding(2) var<storage, read> cluster_light: array<vec4f>;
@group(0) @binding(3) var col_a: texture_2d<f32>;
@group(0) @binding(4) var col_b: texture_2d<f32>;
@group(0) @binding(5) var col_t: texture_2d<f32>;

// Footprint variance per axis, texels^2: a Gaussian sampled at integers keeps its flux within 1.5 % from here up.
const TEXEL_VAR: f32 = 0.25;
struct Quad {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) id: u32,
  @location(1) @interpolate(flat) centre: vec4f, // xy texels, z axial depth, w peak
  @location(2) @interpolate(flat) q: vec4f,      // precision xx, xy, yy; w = 1: evaluate the ray exactly
}
// Texels of the drawn grid per half-resolution texel: 2 when the column is the full-resolution one.
fn grid_scale() -> f32 { return round(f32(textureDimensions(col_t).x) / f32(textureDimensions(col_a).x)); }
fn world_of(v: vec3f) -> vec3f { return vec3f(dot(obs.inv_cam_r0.xyz, v), dot(obs.inv_cam_r1.xyz, v), dot(obs.inv_cam_r2.xyz, v)); }
fn rows(c: Cluster, v: vec3f) -> vec3f { return vec3f(dot(c.m0.xyz, v), dot(c.m1.xyz, v), dot(c.m2.xyz, v)); }

@vertex
fn quad(@builtin(vertex_index) k: u32, @builtin(instance_index) id: u32) -> Quad {
  var o: Quad;
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let c = clusters[id];
  let light = cluster_light[2u * u32(c.m0.w)].xyz;
  let r = c.centre.xyz - vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w);
  let v = vec3f(dot(obs.cam_r0.xyz, r), dot(obs.cam_r1.xyz, r), dot(obs.cam_r2.xyz, r));
  let axial = obs.screen_cfg.z - v.z;
  if (axial <= obs.reserved0.z || all(light <= vec3f(0.0))) { return o; }
  let focal = obs.reserved0.y;
  let at = 0.5 * grid_scale() * (vec2f(obs.cam_r0.w, obs.cam_r1.w) + focal * v.xy / axial);
  let dir = world_of(vec3f(v.xy / axial, -1.0));
  let w = rows(c, dir);
  let ww = max(dot(w, w), 1e-30);
  let texel = 2.0 * axial / (focal * grid_scale());
  let u1 = rows(c, world_of(vec3f(texel, 0.0, 0.0)));
  let u2 = rows(c, world_of(vec3f(0.0, texel, 0.0)));
  let a1 = dot(u1, w);
  let a2 = dot(u2, w);
  let q = vec3f(dot(u1, u1) - a1 * a1 / ww, dot(u1, u2) - a1 * a2 / ww, dot(u2, u2) - a2 * a2 / ww);
  let det = max(q.x * q.z - q.y * q.y, 1e-30);
  let s = vec3f(q.z, -q.y, q.x) / det; // covariance, texels^2
  let f = s + vec3f(TEXEL_VAR, 0.0, TEXEL_VAR);
  let fdet = f.x * f.z - f.y * f.y;
  let exact = min(s.x, s.z) > 9.0;
  let reach = 5.5 * sqrt(vec2f(f.x, f.z));
  let corner = vec2f(f32(k & 1u), f32(k >> 1u)) * 2.0 - 1.0;
  let dims = vec2f(textureDimensions(col_t));
  let p = at + corner * reach;
  o.pos = vec4f(2.0 * p.x / dims.x - 1.0, 1.0 - 2.0 * p.y / dims.y, 0.0, 1.0);
  o.id = id;
  o.centre = vec4f(at, -v.z, c.centre.w * length(dir) / sqrt(ww) / sqrt(det * fdet));
  o.q = vec4f(vec3f(f.z, -f.y, f.x) / fdet, select(0.0, 1.0, exact));
  return o;
}

@fragment
fn light(o: Quad) -> @location(0) vec4f {
  let c = clusters[o.id];
  let xy = o.pos.xy;
  let d = vec3f((2.0 * xy / grid_scale() - vec2f(obs.cam_r0.w, obs.cam_r1.w)) / obs.reserved0.y, -1.0);
  let len = length(d);
  var t = o.centre.z;
  var value = 0.0;
  if (o.q.w > 0.0) {
    let shift = obs.screen_cfg.z;
    let eye = vec3f(obs.inv_cam_r0.w, obs.inv_cam_r1.w, obs.inv_cam_r2.w) + world_of(vec3f(d.xy * shift, 0.0)) - c.centre.xyz;
    let u0 = rows(c, eye);
    let v = rows(c, world_of(d));
    let vv = max(dot(v, v), 1e-30);
    t = -dot(u0, v) / vv;
    let b = u0 + t * v;
    if (t < obs.reserved0.z - shift) { return vec4f(0.0); }
    value = c.centre.w * len * exp(-0.5 * dot(b, b)) / sqrt(vv);
  } else {
    let r = xy - o.centre.xy;
    value = o.centre.w * exp(-0.5 * (o.q.x * r.x * r.x + 2.0 * o.q.y * r.x * r.y + o.q.z * r.y * r.y));
  }
  let p = vec2i(xy / grid_scale());
  let ka = textureLoad(col_a, p, 0);
  let kb = textureLoad(col_b, p, 0);
  let lo0 = ka;
  let lo1 = vec4f(ka.yzw, kb.x);
  let hi0 = kb.xyz;
  let hi1 = kb.yzw;
  let front = dot(clamp((t - lo0) / max(lo1 - lo0, vec4f(1e-7)), vec4f(0.0), vec4f(1.0)), vec4f(1.0))
    + dot(clamp((t - hi0) / max(hi1 - hi0, vec3f(1e-7)), vec3f(0.0), vec3f(1.0)), vec3f(1.0));
  let tau = textureLoad(col_t, vec2i(xy), 0).x * front / 7.0;
  // Display-gain units keep the 16-bit target in range; the publish pass divides them out.
  return vec4f(exp(-obs.k_ext_flags.xyz * tau) * cluster_light[2u * u32(c.m0.w)].xyz * value
    * obs.flux_cfg.y / (len * len * len) * obs.display_weights.w / 64.0, 0.0);
}
