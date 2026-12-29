// #import ./dust-volume-frames.wgsl

// The marched column and light at full resolution: temporal upscaling. The
// rays of the last frames are point samples at known sub-pixel places, so
// the same gather as dust-volume-resolve.wgsl on the output grid, with a
// kernel a pixel or two wide, puts back what a coarser march grid cannot
// hold. Each kept ray is read where it was traced and carried once to this
// view; nothing is resampled, so a moving picture keeps its detail. A held
// view adds to an exact running mean. Depths come from the half-resolution
// pass, whose light also fills pixels that too few rays reached.
//
// Neighbouring pixels want the same rays: a block of 8 x 4 pixels loads
// each once per part, with one affine reprojection per frame (its depth is a smooth
// mean, far wider than the block).
//
// One distance cannot carry near dust and the far light behind it. A parted
// ray is two samples: what lies nearer than the cut, and the rest as that
// near part dims it. Each follows its own distance; the picture is
//   near light + mean T(near) at the near places
//              x sum(dimmed far light) / sum(T(near)) at the far places.
// Transmittance is averaged, not optical depth: that would darken it.
@group(0) @binding(1) var ray_t: texture_2d_array<f32>;
@group(0) @binding(2) var ray_p: texture_2d_array<u32>;
@group(0) @binding(3) var half_t: texture_2d<f32>;
@group(0) @binding(4) var half_m: texture_2d<f32>;
@group(0) @binding(5) var old_f: texture_2d<f32>;
@group(0) @binding(6) var old_n: texture_2d<f32>;
@group(0) @binding(7) var ray_n: texture_2d_array<f32>;
@group(0) @binding(8) var out_f: texture_storage_2d<rgba16float, write>; // tau, sqrt(light * fine.x)
@group(0) @binding(9) var out_n: texture_storage_2d<r32float, write>;    // samples in it

const BLOCK: vec2f = vec2f(4.0, 2.0); // texels
const CAP: u32 = 320u;
struct View {
  q: vec2f,    // the block's centre in that frame
  trust: f32,
  to: vec4f,   // columns of (that frame's texels to this one's)
  lo: vec2i,   // first cell, and how many
  n: vec2u,
}
struct Sample {
  at: vec4f,   // place in this view, weight, 1 = near part
  light: vec4f,
  through: vec4f, // of the near part; w = 1
}
var<workgroup> views: array<View, 16>; // frame k: far 2k, near 2k + 1
var<workgroup> samples: array<Sample, CAP>;
var<workgroup> count: atomic<u32>;
var<workgroup> have_n: u32;

@compute @workgroup_size(8, 4, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>, @builtin(workgroup_id) wid: vec3<u32>, @builtin(local_invocation_index) lid: u32) {
  let dims = textureDimensions(out_f);
  let centre = (vec2f(wid.xy) + 0.5) * BLOCK;
  let radius = u.fine.z;
  let reach = 0.5 * BLOCK + radius;
  let grid = vec2i(textureDimensions(ray_t));
  let held = u.hist.y > 1e5;
  let parted = u.ext.w > 0.0;
  let sets = 2u * u32(u.hist.x);
  if (lid < sets && (parted || (lid & 1u) == 0u)) {
    let k = lid / 2u;
    let cell = dv_ray_cell(u32(u.frame[k].info.x));
    var v = View(centre, 1.0, vec4f(1.0, 0.0, 0.0, 1.0), vec2i(0), vec2u(0u));
    var span = reach;
    var ok = true;
    if (k > 0u) {
      let seen = textureLoad(half_m, min(vec2i(centre), vec2i(textureDimensions(half_m)) - 1), 0);
      let near = (lid & 1u) == 1u;
      let depth = select(seen.y, seen.w, near);
      let rel = select(seen.z, select(seen.z % 1024.0, floor(seen.z / 1024.0), near) / 1023.0, parted);
      v.trust = trust(k, centre, depth, rel);
      v.q = previous(k, centre, depth).xy;
      let x = previous(k, centre + vec2f(1.0, 0.0), depth).xy - v.q;
      let y = previous(k, centre + vec2f(0.0, 1.0), depth).xy - v.q;
      let det = x.x * y.y - x.y * y.x;
      ok = v.trust > 0.02 && abs(det) > 1e-3 && all(abs(v.q) < vec2f(1e5));
      v.to = vec4f(y.y, -x.y, -y.x, x.x) / det;
      span = abs(x) * reach.x + abs(y) * reach.y;
    }
    if (ok) {
      let lo = clamp(vec2i(floor((v.q - span) / cell)), vec2i(0), grid);
      let hi = clamp(vec2i(floor((v.q + span) / cell)) + 1, vec2i(0), grid);
      v.lo = lo;
      v.n = vec2u(clamp(hi - lo, vec2i(0), vec2i(16)));
    }
    views[lid] = v;
  }
  workgroupBarrier();

  // Every invocation takes each 32nd cell of the lists laid end to end.
  var first = 0u;
  var item = lid;
  for (var i = 0u; i < sets; i += select(2u, 1u, parted)) {
    let v = views[i];
    let near = (i & 1u) == 1u;
    let g = u.frame[i / 2u].info;
    let slot = i32(g.y);
    let code = u32(g.x);
    let total = v.n.x * v.n.y;
    for (; item < first + total; item += 32u) {
      let c = item - first;
      let s = v.lo + vec2i(vec2u(c % v.n.x, c / v.n.x));
      let r = ray_at(s, code, textureLoad(ray_p, s, slot, 0).x) - v.q;
      let d = v.to.xy * r.x + v.to.zw * r.y;
      if (any(abs(d) >= reach)) { continue; }
      let e = atomicAdd(&count, 1u);
      if (e >= CAP) { continue; }
      var front = vec4f(0.0);
      if (parted) { front = textureLoad(ray_n, s, slot, 0); }
      var x = front;
      if (!near) { x = textureLoad(ray_t, s, slot, 0); }
      samples[e] = Sample(vec4f(centre + d, v.trust, select(0.0, 1.0, near)),
        ray_light(x) * vec4f(1.0, vec3f(g.z * u.fine.x)), vec4f(exp(-u.ext.xyz * front.x), 1.0));
    }
    first += total;
  }
  workgroupBarrier();
  if (lid == 0u) { have_n = min(atomicLoad(&count), CAP); }
  let have = workgroupUniformLoad(&have_n);

  if (any(gid.xy >= dims)) { return; }
  let p = 0.5 * (vec2f(gid.xy) + 0.5);
  var far = vec4f(0.0);
  var far_through = vec4f(0.0);
  var front = vec4f(0.0);
  var through = vec4f(0.0);
  let inv = 1.0 / radius;
  for (var e = 0u; e < have; e++) {
    let at = samples[e].at;
    let tent = 1.0 - abs(at.xy - p) * inv;
    if (min(tent.x, tent.y) > 0.0) {
      let w = at.z * tent.x * tent.y;
      if (at.w > 0.5) {
        front += w * samples[e].light;
        through += w * samples[e].through;
      } else {
        far += w * samples[e].light;
        far_through += w * samples[e].through;
      }
    }
  }
  var n = far_through.w;
  var mean = far / max(n, 1e-20);
  if (parted) {
    let lit = far.yzw / max(far_through.xyz, vec3f(1e-12));
    let inv_n = 1.0 / max(through.w, 1e-20);
    mean = vec4f(mean.x + front.x * inv_n, (front.yzw + through.xyz * lit) * inv_n);
    n = min(n, through.w);
  }
  if (n < u.kern.z) {
    let g = p - 0.5;
    let b = floor(g);
    let f = g - b;
    let top = vec2i(textureDimensions(half_t)) - 1;
    var fill = vec4f(0.0);
    for (var c = 0; c < 4; c++) {
      let o = vec2i(c & 1, c >> 1);
      let w = select(1.0 - f, f, o == vec2i(1));
      fill += w.x * w.y * textureLoad(half_t, clamp(vec2i(b) + o, vec2i(0), top), 0);
    }
    mean = mix(fill * vec4f(1.0, vec3f(u.fine.x)), mean, n / u.kern.z);
  }
  if (held) {
    let m = textureLoad(old_n, vec2i(gid.xy), 0).x;
    let old = ray_light(textureLoad(old_f, vec2i(gid.xy), 0)) * vec4f(1.0, vec3f(u.fine.y));
    mean = select(mean, (n * mean + m * old) / max(n + m, 1e-20), m > 0.0);
    n += m;
  }
  textureStore(out_f, gid.xy, vec4f(mean.x, min(sqrt(max(mean.yzw, vec3f(0.0))), vec3f(65000.0))));
  textureStore(out_n, gid.xy, vec4f(n, 0.0, 0.0, 0.0));
}
