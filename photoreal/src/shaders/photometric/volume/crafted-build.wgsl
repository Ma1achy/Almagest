// The second pair of distances of a front map, from the crafted gas alone. Physics, channels and CPU twin:
// physics/nebular/crafted-front.ts (craftRay, buildCraftMap). Runs after hii-build.wgsl in its module, with its
// job and buffers: the finished map gives the front, and the scratch it no longer needs holds the raw pair, then
// the smoothed map and its mips. job._pw: first row of the region's block.
const CB_STEPS: u32 = 160u;
const CB_BARE: f32 = 0.58295;      // cII x CRAFT_BARE, pc
// The scene's gas pipelines bind the turbulence tile here too (hii-march.wgsl).
@group(1) @binding(25) var t_stir: texture_3d<f32>;

fn cb_raw(i: vec2u) -> u32 { return HB_WORK0 + 4u * (i.x + job.n * i.y); }
fn cb_level(l: u32) -> u32 {
  var o = HB_WORK0 + 4u * job.n * job.n;
  for (var i = 0u; i < l; i++) { o += 4u * (job.n >> i) * (job.n >> i); }
  return o;
}

@compute @workgroup_size(8, 8)
fn cb_pair(@builtin(global_invocation_id) id: vec3u) {
  let at = u32(job._pw);
  let d = normalize(hb_oct((vec2f(id.xy) + 0.5) / f32(job.n)));
  let width = sqrt(12.566371 * hb_share(id.xy, job.n));
  let mean_r = state[0].x;
  let front = mean_r * exp(work[hb_levels(0u) + 8u * (id.x + job.n * id.y)]);
  var ids = 0u;
  var lo = 1e9;
  var hi = 0.0;
  for (var k = 0u; k < u32(vt_tables[at].x); k++) {
    let ball = vt_tables[at + 1u + 3u * k];
    let b = dot(ball.xyz, d);
    let h2 = ball.w * ball.w - dot(ball.xyz, ball.xyz) + b * b;
    if (h2 <= 0.0) { continue; }
    let h = sqrt(h2);
    if (b + h <= 0.0) { continue; }
    ids |= 1u << k;
    lo = min(lo, max(b - h, 0.02 * mean_r));
    hi = max(hi, b + h);
  }
  hi = min(hi, 1.6 * front);
  var pair = vec4f(0.0);
  if (ids != 0u && lo < hi) {
    var r = lo;
    var eaten = 0.0;
    var a = 0.0;
    var b = 0.0;
    var rho = 0.0;
    let least = (hi - lo) / f32(3u * CB_STEPS);
    for (var k = 0u; k < CB_STEPS && r < hi; k++) {
      let s = crf_density(at, ids, d * r, width * r);
      let dr = min(max(max(s.gap, 0.5 * width * r), least), hi - r);
      let ion = state[1].y * pow(max(r / mean_r, 0.15), -1.5);
      if (s.n > ion) {
        let x = sqrt(s.n / ion) * dr;
        if (a == 0.0 && eaten + x >= CB_BARE) { a = r + dr * (CB_BARE - eaten) / x; rho = s.radius; }
        eaten += x;
        if (s.n > 4.0 * ion) { b = r + dr; }
      }
      r += dr;
    }
    if (a > 0.0 && a < front) {
      let c = smoothstep(0.0, 0.6, eaten / CB_BARE - 1.0);
      pair = c * vec4f(log(vec3f(a, max(a, b), rho) / mean_r), 1.0);
    }
  }
  let o = cb_raw(id.xy);
  for (var c = 0u; c < 4u; c++) { work[o + c] = pair[c]; }
}

// One texel of smoothing, across the seams too: a ray stands for a patch, not a line.
@compute @workgroup_size(8, 8)
fn cb_smooth(@builtin(global_invocation_id) id: vec3u) {
  var sum = vec4f(0.0);
  for (var k = 0; k < 9; k++) {
    let q = vec2i(k % 3, k / 3) - 1;
    let o = cb_raw(hb_wrap(vec2i(id.xy) + q, i32(job.n)));
    let w = select(0.2, 0.6, q.x == 0) * select(0.2, 0.6, q.y == 0);
    sum += w * vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]);
  }
  let o = cb_level(0u) + 4u * (id.x + job.n * id.y);
  for (var c = 0u; c < 4u; c++) { work[o + c] = sum[c]; }
}

@compute @workgroup_size(8, 8)
fn cb_mip(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n || id.y >= n) { return; }
  let src = cb_level(job.level - 1u);
  var sum = vec4f(0.0);
  var ws = 0.0;
  for (var j = 0u; j < 4u; j++) {
    let i = 2u * id.xy + vec2u(j & 1u, j >> 1u);
    let w = hb_solid(i, 2u * n);
    let o = src + 4u * (i.x + 2u * n * i.y);
    sum += w * vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]);
    ws += w;
  }
  let d = cb_level(job.level) + 4u * (id.x + n * id.y);
  for (var c = 0u; c < 4u; c++) { work[d + c] = sum[c] / ws; }
}

// Every level with its border, laid out as hb_store does, into the first layer of the staging buffer.
@compute @workgroup_size(8, 8)
fn cb_store(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n + 2u || id.y >= n + 2u) { return; }
  var at = id.xy;
  if (job.level > 0u) {
    at.x += job.n + 2u;
    for (var i = 1u; i < job.level; i++) { at.y += (job.n >> i) + 2u; }
  }
  let s = hb_wrap(vec2i(id.xy) - 1, i32(n));
  let o = cb_level(job.level) + 4u * (s.x + n * s.y);
  cells[at.x + job.row_words * at.y] = vec2u(pack2x16float(vec2f(work[o], work[o + 1u])), pack2x16float(vec2f(work[o + 2u], work[o + 3u])));
}
