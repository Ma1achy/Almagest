struct WavePass {
  grid: vec4u,
  colour_a: vec4f,
  colour_b: vec4f,
  weight_a: vec4f,
  weight_b: vec4f,
}

@group(0) @binding(0) var<uniform> wave: WavePass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read> field_in: array<vec4f>;
@group(0) @binding(3) var<storage, read> opening_in: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> field_out: array<vec4f>;

// #import anatomy.wgsl

fn turned(a: vec2f, angle: f32) -> vec2f {
  let c = cos(angle);
  let s = sin(angle);
  return vec2f(a.x * c - a.y * s, a.x * s + a.y * c);
}

fn pupil_point(cell: vec2u) -> vec2f {
  let n = f32(wave.grid.x);
  return (vec2f(cell) - 0.5 * n + 0.5) * window_mm() / n;
}

fn clear_of_lashes(p: vec2f, soft: f32) -> f32 {
  var clear = 1.0;
  var nearest = 1e6;
  var hair = 0u;
  for (var i = 0u; i < lash_near_count(); i++) {
    let lash = lash_of(i);
    let d = p - (lash.at.xy - toward() * lash.at.z);
    let run = (lash.along.xy - toward() * lash.along.z) * lash.span;
    let reach = 0.5 * length(run) + lash.radius + 2.0 * soft;
    if (dot(d, d) > reach * reach) { continue; }
    if (lash.hair != hair) {
      clear *= smoothstep(-0.5, 0.5, nearest / soft);
      nearest = 1e6;
      hair = lash.hair;
    }
    let t = clamp(dot(d, run) / max(dot(run, run), 1e-9), -0.5, 0.5);
    nearest = min(nearest, length(d - t * run) - mix(lash.radius, lash.far_radius, t + 0.5));
  }
  return clear * smoothstep(-0.5, 0.5, nearest / soft);
}

// source: OSA Zernike terms (ANSI Z80.28) over a fixed pupil of 6 mm; a smaller pupil cuts the same wave
fn late_um(p: vec2f) -> f32 {
  let at = u32(anatomy[1].w);
  let a = anatomy[at];
  let b = anatomy[at + 1u];
  let q = p / 3.0;
  let r2 = dot(q, q);
  let q2 = vec2f(q.x * q.x - q.y * q.y, 2.0 * q.x * q.y);
  let q3 = vec2f(q2.x * q.x - q2.y * q.y, q2.x * q.y + q2.y * q.x);
  var late = a.x * 1.7320508 * (2.0 * r2 - 1.0) + a.y * 2.2360680 * (6.0 * r2 * r2 - 6.0 * r2 + 1.0);
  late += 2.4494897 * dot(a.zw, q2) + 2.8284271 * (3.0 * r2 - 2.0) * dot(b.xy, q);
  return late + 2.8284271 * dot(b.zw, q3);
}

fn clear_of_lids(p: vec2f, soft: f32) -> f32 {
  var open = 1.0;
  for (var i = 0u; i < lid_count(); i++) {
    let lid = lid_of(i);
    open *= mix(1.0, sqrt(max(lid.passes.y, 0.0)), lid_shade(lid, p, toward(), soft));
  }
  return open;
}

@compute @workgroup_size(8, 8)
fn opening_made(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.grid.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let p = pupil_point(gid.xy);
  let cell = window_mm() / f32(n);
  field_out[gid.y * n + gid.x] = vec4f(clear_of_lashes(p, 1.2 * cell), clear_of_lids(p, 1.5 * cell), pupil_opening(p, cell), late_um(p));
}

@compute @workgroup_size(8, 8)
fn wave_enters(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= wave.grid.x || gid.y >= wave.grid.x) { return; }
  let at = gid.y * wave.grid.x + gid.x;
  let clear = opening_in[at].x;
  field_out[at] = vec4f(clear, 0.0, clear, 0.0);
}

// source: Goodman, Introduction to Fourier Optics, Fresnel transfer exp(-i pi lambda z f^2)
@compute @workgroup_size(8, 8)
fn wave_travels(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.grid.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let at = gid.y * n + gid.x;
  let f = (vec2f(gid.xy) - select(vec2f(0.0), vec2f(f32(n)), gid.xy >= vec2u(n / 2u))) / window_mm();
  let angle = -3.14159265 * dot(f, f) * wave.colour_a.w;
  let v = field_in[at] / f32(n * n);
  field_out[at] = vec4f(turned(v.xy, angle * wave.colour_a.x), turned(v.zw, angle * wave.colour_b.x));
}

@compute @workgroup_size(8, 8)
fn wave_at_pupil(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.grid.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let at = gid.y * n + gid.x;
  let open = opening_in[at];
  let passed = open.y * open.z;
  if (passed <= 0.0) { field_out[at] = vec4f(0.0); return; }
  let p = pupil_point(gid.xy);
  let r2 = dot(p, p);
  let swap = select(-1.0, 1.0, ((gid.x + gid.y) & 1u) == 0u);
  let v = field_in[at] * passed * swap;
  let a = 6.2831853 * (open.w + 0.5 * wave.colour_a.y * r2) / (wave.colour_a.x * 1000.0);
  let b = 6.2831853 * (open.w + 0.5 * wave.colour_b.y * r2) / (wave.colour_b.x * 1000.0);
  field_out[at] = vec4f(turned(v.xy, a), turned(v.zw, b));
}

@compute @workgroup_size(64)
fn sum_rows(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.grid.x;
  if (gid.x >= n) { return; }
  var sum = vec4f(0.0);
  for (var x = 0u; x < n; x++) {
    let v = field_in[gid.x * n + x];
    let open = opening_in[gid.x * n + x];
    sum += vec4f(dot(v.xy, v.xy), dot(v.zw, v.zw), open.y * open.y * open.z * open.z, open.z * open.z);
  }
  field_out[gid.x] = sum;
}

@compute @workgroup_size(1)
fn sum_all(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x > 0u) { return; }
  var sum = vec4f(0.0);
  for (var y = 0u; y < wave.grid.x; y++) { sum += field_in[y]; }
  let cell = window_mm() / f32(wave.grid.x);
  field_out[0] = vec4f(sum.xy, sum.zw * cell * cell);
}

fn power_at(cell: vec2i) -> vec2f {
  let n = i32(wave.grid.x);
  if (cell.x < 0 || cell.y < 0 || cell.x >= n || cell.y >= n) { return vec2f(0.0); }
  let v = field_in[u32(cell.y * n + cell.x)];
  return vec2f(dot(v.xy, v.xy), dot(v.zw, v.zw));
}

fn power_between(place: vec2f) -> vec2f {
  let c = vec2i(floor(place));
  let f = fract(place);
  return mix(mix(power_at(c), power_at(c + vec2i(1, 0)), f.x), mix(power_at(c + vec2i(0, 1)), power_at(c + vec2i(1, 1)), f.x), f.y);
}

// source: a cell of the grid is wavelength / window wide, so every colour is read from inside its own grid onto the angles of the shortest, weighed by the solid angle
@compute @workgroup_size(8, 8)
fn gather_colours(@builtin(global_invocation_id) gid: vec3u) {
  let n = wave.grid.x;
  if (gid.x >= n || gid.y >= n) { return; }
  let at = gid.y * n + gid.x;
  let total = opening_in[0];
  let away = vec2f(gid.xy) - f32(n / 2u);
  let scale_a = wave.weight_a.w / wave.colour_a.x;
  let scale_b = wave.weight_a.w / wave.colour_b.x;
  let whole = f32(n) * f32(n);
  let a = power_between(away * scale_a + f32(n / 2u)).x * scale_a * scale_a / max(whole * total.x, 1e-20);
  let b = power_between(away * scale_b + f32(n / 2u)).y * scale_b * scale_b / max(whole * total.y, 1e-20);
  let seen = vec4f(wave.weight_a.xyz * a + wave.weight_b.xyz * b, 0.0);
  field_out[at] = select(field_out[at] + seen, seen, wave.grid.y == 0u);
  if (at == 0u) { field_out[n * n] = total; }
}
