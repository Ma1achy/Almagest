// source: cloud/cmb layer.py (_sample, _march), sheets.py (lookup, scale, lic); cMpc
struct SlabParams {
  right: vec4f,
  down: vec4f,
  back: vec4f,
  slab_x: vec4f,
  slab_y: vec4f,
  slab_z: vec4f,
  eye: vec4f,
  size: vec4f,
  radii: vec4f,
  look: vec4f,
  march: vec4f,
  table: vec4f,
  motion: vec4f,
  dims: vec4u,
  slab_dims: vec4u,
  fg_scale: vec4f,
}

@group(0) @binding(0) var<uniform> v: SlabParams;
@group(0) @binding(1) var<storage, read> tables: array<vec4f>;
@group(0) @binding(2) var<storage, read> sky_rings: array<f32>;
@group(0) @binding(3) var<storage, read> baked: array<vec4f>;
@group(0) @binding(4) var<storage, read> fg_cols: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> picture: array<vec4f>;

const PI_SLAB: f32 = 3.14159265359;
const LIGHTS_SLAB: u32 = 4096u;

fn ring_at(d: vec3f, n: f32) -> vec2f {
  let th = atan2(length(d.xy), d.z);
  return vec2f(n - 1.0 - (th * (n + 0.5) / PI_SLAB - 0.75), fract(atan2(d.y, d.x) / (2.0 * PI_SLAB)) * 2.0 * n);
}

fn wrap_ring(at: vec2i, n: i32) -> vec2i {
  var p = at;
  if (p.x < 0) { p = vec2i(-1 - p.x, p.y + n); }
  else if (p.x >= n) { p = vec2i(2 * n - 1 - p.x, p.y + n); }
  return vec2i(((p.y % (2 * n)) + 2 * n) % (2 * n), p.x);
}

fn cubic_w(f: f32) -> vec4f {
  let g = f * f;
  let h = g * f;
  return vec4f(-0.5 * h + g - 0.5 * f, 1.5 * h - 2.5 * g + 1.0, -1.5 * h + 2.0 * g + 0.5 * f, 0.5 * h - 0.5 * g);
}

fn sample_sky_rings(d: vec3f) -> f32 {
  let n = i32(v.dims.z);
  if (n <= 0) { return 0.0; }
  let at = ring_at(d, f32(n));
  let i = vec2i(floor(at));
  let f = at - floor(at);
  let a = cubic_w(f.x);
  let b = cubic_w(f.y);
  let nlon = 2 * n;
  var t = 0.0;
  for (var r = 0; r < 4; r++) {
    for (var c = 0; c < 4; c++) {
      let w = wrap_ring(i + vec2i(r, c) - 1, n);
      t += a[r] * b[c] * sky_rings[u32(w.y * nlon + w.x)];
    }
  }
  return t;
}

fn light_lut(temp_k: f32) -> vec3f {
  let lut_n = select(LIGHTS_SLAB, v.slab_dims.w, v.slab_dims.w > 0u);
  let q = clamp((log(max(temp_k, 1.0)) - v.table.x) / v.table.y, 0.0, f32(lut_n) - 1.001);
  let i = u32(q);
  return exp(mix(tables[i].xyz, tables[i + 1u].xyz, q - f32(i)));
}

fn opacity_at(rho: f32) -> f32 {
  let n = v.dims.w;
  let e = clamp((rho - v.radii.y) / v.radii.z, 0.0, f32(n) - 1.001);
  let i = u32(e);
  let j = i + 1u;
  return exp(mix(tables[LIGHTS_SLAB + i / 4u][i % 4u], tables[LIGHTS_SLAB + j / 4u][j % 4u], e - f32(i)));
}

fn sample_baked(u: vec3f) -> vec3f {
  let sw = v.slab_dims.x;
  let sh = v.slab_dims.y;
  let sd = v.slab_dims.z;
  let nf = vec3f(f32(sw), f32(sh), f32(sd));
  let m = min(min(u.x, nf.x - 1.0 - u.x) / (0.06 * nf.x), min(u.y, nf.y - 1.0 - u.y) / (0.06 * nf.y));
  if (m <= 0.0 || v.march.w == 0.0) { return vec3f(0.0); }
  let c = clamp(floor(u + 0.5), vec3f(1.0), nf - 2.0);
  let f = clamp(u - c, vec3f(-0.5), vec3f(0.5));
  let w = array<vec3f, 3>(0.5 * (0.5 - f) * (0.5 - f), 0.75 - f * f, 0.5 * (0.5 + f) * (0.5 + f));
  var o = vec3f(0.0);
  let ci = vec3i(c);
  for (var y = 0; y < 3; y++) {
    let iy = u32(ci.y + y - 1);
    for (var x = 0; x < 3; x++) {
      let ix = u32(ci.x + x - 1);
      let wxy = w[x].x * w[y].y;
      let base = (iy * sw + ix) * sd;
      for (var z = 0; z < 3; z++) {
        let iz = u32(ci.z + z - 1);
        o += wxy * w[z].z * baked[base + iz].xyz;
      }
    }
  }
  let k = min(m, 1.0);
  return o * (k * k * (3.0 - 2.0 * k));
}

fn march_slab(d: vec3f) -> vec3f {
  let cam = vec3f(v.slab_x.w, v.slab_y.w, v.slab_z.w);
  let rs = v.eye.w;
  let rlo = v.radii.x;
  let rhi = rlo + v.size.w * f32(v.slab_dims.z - 1u);
  let b = dot(cam, d);
  let far = length(cam);
  var s = 0.0;
  if (far < rlo) {
    let h2 = (rlo - far) * (rlo + far);
    s = h2 / (b + sqrt(max(b * b + h2, 0.0)));
  }
  var left = 1.0;
  var last = 0.0;
  var have = false;
  var mid = s;
  var sum = vec3f(0.0);
  let g = v.look.x * v.look.y;
  for (var it = 0; it < 2000; it++) {
    var p = cam + s * d;
    var rho = length(p);
    let q = dot(p, d);
    if (rho < rlo - 1.0 && q <= 0.0) {
      s += -q + sqrt(max(q * q + (rlo - rho) * (rlo + rho), 0.0)) + 0.001;
      have = false;
      continue;
    }
    let step = min(v.march.x, v.march.y / opacity_at(rho) + 0.02);
    let m = s + 0.5 * step;
    p = cam + m * d;
    rho = length(p);
    var o = vec3f(0.0);
    if (p.z > 0.0) {
      let f = rs / p.z;
      o = sample_baked(vec3f((p.xy * f + v.size.xy) / v.size.z, (min(rho, rhi) - rlo) / v.size.w));
    }
    let k = opacity_at(rho) * exp(min(g * o.y, 8.0) - 0.5 * g * g * v.radii.w);
    var dop = 0.0;
    if (have) { dop = (o.z - last) / (m - mid); }
    last = o.z;
    mid = m;
    have = true;
    var th = v.look.x * (o.x - dop);
    th = th / sqrt(1.0 + (th / 0.38) * (th / 0.38));
    let a = 1.0 - exp(-k * step);
    sum += left * a * light_lut(v.look.z * (1.0 + th));
    left *= 1.0 - a;
    s += step;
    if (left < v.march.z || rho > rhi + 400.0) { break; }
  }
  return sum / max(1.0 - left, 1e-6);
}

fn from_home(d: vec3f) -> vec3f {
  let b = dot(d, v.eye.xyz);
  let far = length(v.eye.xyz);
  let h2 = (v.eye.w - far) * (v.eye.w + far);
  return normalize(v.eye.xyz + d * (-b + sqrt(max(b * b + h2, 0.0))));
}

@compute @workgroup_size(8, 8)
fn cs_slab(@builtin(global_invocation_id) gid: vec3u) {
  let width = v.dims.x;
  let height = v.dims.y;
  if (gid.x >= width || gid.y >= height) { return; }
  let idx = gid.y * width + gid.x;
  let sx = (f32(gid.x) + 0.5 - v.down.w) / v.right.w;
  let sy = (f32(gid.y) + 0.5 - v.back.w) / v.right.w;
  let d = normalize(sx * v.right.xyz + sy * v.down.xyz - v.back.xyz);
  var sum = vec3f(0.0);
  if (v.look.w > 0.0) {
    let seen = from_home(d);
    var t = v.look.x * sample_sky_rings(seen);
    if (v.fg_scale.w > 0.5) {
      let fg = fg_cols[idx];
      t += v.look.x * dot(fg.xyz, v.fg_scale.xyz) * fg.w;
    }
    if (v.look.x > 1.0 && v.table.z > 0.5) { t = t / sqrt(1.0 + (t / 0.9) * (t / 0.9)); }
    let moved = sqrt(1.0 - v.motion.w * v.motion.w) / (1.0 - v.motion.w * dot(d, v.motion.xyz));
    sum += v.look.w * light_lut(v.look.z * moved * (1.0 + t));
  }
  if (v.look.w < 1.0) {
    let dir_slab = vec3f(dot(d, v.slab_x.xyz), dot(d, v.slab_y.xyz), dot(d, v.slab_z.xyz));
    sum += (1.0 - v.look.w) * march_slab(dir_slab);
  }
  picture[idx] = vec4f(sum, 1.0);
}
