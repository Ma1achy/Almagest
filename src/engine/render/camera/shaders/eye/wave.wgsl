struct WavePass {
  size: vec4u,
  out_size: vec4u,
  colour_a: vec4f,
  colour_b: vec4f,
  weight_a: vec4f,
  weight_b: vec4f,
}

@group(0) @binding(0) var<uniform> wave: WavePass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read> field_in: array<vec4f>;
@group(0) @binding(3) var<storage, read> shadow_in: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> field_out: array<vec4f>;

// #import anatomy.wgsl

fn turned(a: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(a.x * c - a.y * s, a.x * s + a.y * c);
}

fn pupil_point(cell: vec2u) -> vec2f {
  let n = f32(wave.size.x);
  return (vec2f(cell) - 0.5 * n + 0.5) * window_mm() / n;
}

@compute @workgroup_size(8, 8)
fn lash_shadows(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= wave.size.x || gid.y >= wave.size.x) { return; }
  let p = pupil_point(gid.xy);
  let soft = window_mm() / f32(wave.size.x);
  var clear = vec4f(1.0);
  for (var i = 0u; i < lash_near_count(); i++) {
    let lash = lash_of(i);
    let d = p - (lash.at.xy - toward() * lash.at.z);
    let flat_along = lash.along.xy - toward() * lash.along.z;
    let half_span = 0.5 * lash.span * length(flat_along);
    let reach = half_span + lash.radius + soft;
    if (dot(d, d) > reach * reach) { continue; }
    let axis = flat_along / max(length(flat_along), 1e-5);
    let t = dot(d, axis);
    let across = abs(d.x * axis.y - d.y * axis.x);
    let covered = clamp(min(lash.radius, across + 0.5 * soft) - max(-lash.radius, across - 0.5 * soft), 0.0, soft) / soft;
    clear[lash.slab] *= 1.0 - covered * edge(half_span - abs(t), soft);
  }
  field_out[gid.y * wave.size.x + gid.x] = clear;
}

@compute @workgroup_size(8, 8)
fn wave_enters(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= wave.size.x || gid.y >= wave.size.x) { return; }
  let at = gid.y * wave.size.x + gid.x;
  let clear = select(1.0, shadow_in[at][wave.size.y], wave.size.z > 0u);
  field_out[at] = vec4f(clear, 0.0, clear, 0.0);
}

// source: Goodman, Introduction to Fourier Optics, Fresnel transfer exp(-i pi lambda z f^2)
@compute @workgroup_size(8, 8)
fn wave_travels(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.size.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let at = gid.y * n + gid.x;
  let f = (vec2f(gid.xy) - select(vec2f(0.0), vec2f(f32(n)), gid.xy >= vec2u(n / 2u))) / window_mm();
  let angle = -3.14159265 * dot(f, f) * wave.colour_a.w;
  let v = field_in[at] / f32(n * n);
  field_out[at] = vec4f(turned(v.xy, angle * wave.colour_a.x), turned(v.zw, angle * wave.colour_b.x));
}

@compute @workgroup_size(8, 8)
fn wave_shaded(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= wave.size.x || gid.y >= wave.size.x) { return; }
  let at = gid.y * wave.size.x + gid.x;
  field_out[at] = field_in[at] * shadow_in[at][wave.size.y];
}

// source: OSA Zernike terms (ANSI Z80.28) over a fixed pupil of 6 mm; a smaller pupil cuts the same wave
fn late_um(p: vec2f) -> f32 {
  let at = u32(anatomy[1].w);
  let a = anatomy[at];
  let b = anatomy[at + 1u];
  let c = anatomy[at + 2u];
  let q = p / 3.0;
  let r2 = dot(q, q);
  let q2 = vec2f(q.x * q.x - q.y * q.y, 2.0 * q.x * q.y);
  let q3 = vec2f(q2.x * q.x - q2.y * q.y, q2.x * q.y + q2.y * q.x);
  let q5 = vec2f(q3.x * q2.x - q3.y * q2.y, q3.x * q2.y + q3.y * q2.x);
  var late = a.x * 1.7320508 * (2.0 * r2 - 1.0) + a.y * 2.2360680 * (6.0 * r2 * r2 - 6.0 * r2 + 1.0);
  late += 2.4494897 * dot(a.zw, q2) + 2.8284271 * (3.0 * r2 - 2.0) * dot(b.xy, q);
  late += 2.8284271 * dot(b.zw, q3) + 3.4641016 * dot(c.xy, q5);
  for (var i = 0u; i < u32(c.w); i++) {
    let ripple = anatomy[at + 3u + i];
    late += ripple.w * cos(dot(ripple.xy, p) + ripple.z);
  }
  return late;
}

fn opening(p: vec2f) -> vec3f {
  let soft = window_mm() / f32(wave.size.x);
  let pupil = pupil_opening(p, soft);
  var open = pupil;
  var still = pupil;
  for (var i = 0u; i < lid_count(); i++) {
    let lid = lid_of(i);
    let gap = lid_gap(lid, p, toward());
    let shade = 1.0 - edge(gap.x, soft) * edge(gap.y, soft);
    let passes = mix(1.0, max(lid.passes.y, 0.0), shade);
    open *= passes;
    still *= passes * mix(1.0, smoothstep(0.35 * lid.tear.x, lid.tear.x, gap.x), select(0.0, 1.0, lid.tear.x > 0.0));
  }
  return vec3f(pupil, open, still);
}

@compute @workgroup_size(8, 8)
fn wave_at_pupil(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.size.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let at = gid.y * n + gid.x;
  let p = pupil_point(gid.xy);
  let open = opening(p);
  if (open.z <= 0.0) { field_out[at] = vec4f(0.0); return; }
  let r2 = dot(p, p);
  // source: Stiles-Crawford effect, 10^(-.05 r^2) in light, half of the exponent in amplitude
  let passed = sqrt(open.z) * pow(10.0, -0.5 * wave.colour_b.w * r2);
  let swap = select(-1.0, 1.0, ((gid.x + gid.y) & 1u) == 0u);
  let late = late_um(p);
  let v = field_in[at] * passed * swap;
  let a = 6.2831853 * (late + 0.5 * wave.colour_a.y * r2) / (wave.colour_a.x * 1000.0);
  let b = 6.2831853 * (late + 0.5 * wave.colour_b.y * r2) / (wave.colour_b.x * 1000.0);
  field_out[at] = vec4f(turned(v.xy, a), turned(v.zw, b));
}

@compute @workgroup_size(64)
fn sum_rows(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.size.x;
  if (gid.x >= n) { return; }
  var sum = vec4f(0.0);
  for (var x = 0u; x < n; x++) {
    let v = field_in[gid.x * n + x];
    let open = opening(pupil_point(vec2u(x, gid.x)));
    sum += vec4f(dot(v.xy, v.xy), dot(v.zw, v.zw), open.y, open.y - open.z);
  }
  field_out[gid.x] = sum;
}

@compute @workgroup_size(1)
fn sum_all(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x > 0u) { return; }
  var sum = vec4f(0.0);
  for (var y = 0u; y < wave.size.x; y++) { sum += field_in[y]; }
  let cell = window_mm() / f32(wave.size.x);
  field_out[0] = vec4f(sum.xy, sum.zw * cell * cell);
}

fn power_box(centre: vec2f, wide: f32, second: bool) -> f32 {
  let n = f32(wave.size.x);
  let low = centre - 0.5 * wide;
  let high = centre + 0.5 * wide;
  let from_cell = max(vec2i(floor(low)), vec2i(0));
  let to_cell = min(vec2i(floor(high)), vec2i(i32(wave.size.x) - 1));
  var sum = 0.0;
  for (var y = from_cell.y; y <= to_cell.y; y++) {
    let tall = min(high.y, f32(y) + 1.0) - max(low.y, f32(y));
    for (var x = from_cell.x; x <= to_cell.x; x++) {
      let v = field_in[u32(y) * wave.size.x + u32(x)];
      let part = select(v.xy, v.zw, second);
      sum += dot(part, part) * tall * (min(high.x, f32(x) + 1.0) - max(low.x, f32(x)));
    }
  }
  return sum;
}

// source: angles of the grid are wavelength / window; what the grid cannot hold is handed to the far laws between 62 and 92 % of its reach
@compute @workgroup_size(8, 8)
fn gather_colours(@builtin(global_invocation_id) gid: vec3u) {
  let size = wave.out_size.x;
  if (gid.x >= size || gid.y >= size) { return; }
  let n = f32(wave.size.x);
  let d = vec2f(gid.xy) - 0.5 * f32(size - 1u);
  let away = vec2f(-d.x, d.y);
  let step_rad = wave.weight_a.w;
  var seen = vec3f(0.0);
  let total = shadow_in[0];
  for (var k = 0u; k < 2u; k++) {
    let colour = select(wave.colour_a, wave.colour_b, k == 1u);
    let weight = select(wave.weight_a.xyz, wave.weight_b.xyz, k == 1u);
    let wide = step_rad * window_mm() / colour.x;
    let r = length(d) * wide;
    let kept = 1.0 - smoothstep(0.62, 0.92, r / (0.5 * n));
    if (kept <= 0.0) { continue; }
    let box = max(wide, 1.0);
    let power = power_box(vec2f(0.5 * n + 0.5) + away * wide, box, k == 1u) * (wide * wide) / (box * box);
    seen += weight * kept * power / max(n * n * select(total.x, total.y, k == 1u), 1e-20);
  }
  field_out[wave.out_size.y * size * size + gid.y * size + gid.x] = vec4f(seen, 0.0);
}
