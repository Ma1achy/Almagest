// The veils of the Petrova line: a net for each cloth, laid by the clock (star-life/veil.ts), then drawn as strips, their light added up. Lengths in radii of the star, on its axes.
struct VeilView {
  right: vec4f, up: vec4f, ahead: vec4f, eye: vec4f,   // axes of the picture; w: focal length, pixels; half width and half height; how near the eye is to the stream, 0 to 1
  shine: vec4f, hour: vec4f, share: vec4f,             // as ArcView of petrova-points.wgsl; w of shine: places of a path
  net: vec4f, flow: vec4f,                             // rows, columns, cloths, rows of numbers a cloth; length of the way, how much brighter a blaze is, cells a second out and back over the shadow of a cell, for a width of one radius at the mean speed
}
@group(0) @binding(0) var<uniform> v: VeilView;
@group(0) @binding(1) var<storage, read> paths: array<vec4f>;
@group(0) @binding(2) var<storage, read> cloth: array<vec4f>;
@group(0) @binding(3) var<storage, read> rows_at: array<f32>;
@group(0) @binding(4) var<storage, read_write> laid: array<vec4f>;   // place from the eye, light of a layer looked at straight
const SWAYS = 3u; const FOLDS = 9u; const STREAKS = 19u; const GUSTS = 47u; const BLAZES = 56u; const MOST = 64u;
const DAYS = vec3f(1.9, 0.47, 0.16);
// Place of a share of the way among the places of a path: they lie fine near both ends (arc.ts, WAY).
fn veil_index(f: f32) -> f32 { return (v.shine.w - 1.0) * select(1.0 - 0.5 * pow(2.0 * (1.0 - f), 1.0 / 3.0), 0.5 * pow(2.0 * f, 1.0 / 3.0), f < 0.5); }
fn veil_path(c: u32, f: f32) -> vec4f { let x = clamp(veil_index(clamp(f, 0.0, 1.0)), 0.0, v.shine.w - 1.001); let i = u32(x); let o = c * u32(v.shine.w) + i; return mix(paths[o], paths[o + 1u], x - f32(i)); }
@compute @workgroup_size(8) fn lay_row(@builtin(global_invocation_id) id: vec3u) {
  let cols = u32(v.net.y); let c = id.y; if (id.x >= u32(v.net.x) || c >= u32(v.net.z)) { return; }
  let o = c * u32(v.net.w); let f = rows_at[id.x]; let l = f * v.flow.x; let head = cloth[o]; let slow = cloth[o + 2u];
  let here = veil_path(c, f); let way = normalize(veil_path(c, f + 0.002).xyz - veil_path(c, f - 0.002).xyz + vec3f(1e-9)); let e1 = normalize(cross(way, vec3f(0.0, 0.0, 1.0))); let e2 = cross(way, e1);
  var middle = here.xyz; for (var i = 0u; i < 6u; i++) { let w = cloth[o + SWAYS + i]; middle += here.w * w.x * sin(l * w.y + w.z) * select(e1, e2, w.w > 0.5); }
  let wide = head.y * here.w; let ease = 1.0 - exp(-(l / 3.0) * (l / 3.0)); let first = head.z + slow.x * sin(l / 23.0 + slow.y);
  let near = 2.0 * min(f, 1.0 - f); let part = 0.5 * sqrt(max(near, 0.0)); let gone = select(1.0 - part, part, f < 0.5); let day = select(1.0 - gone, gone, head.w > 0.5) * v.shine.z;
  let lump = exp(dot(v.share.xyz, sin(6.2831853 * (day / DAYS - v.hour.xyz) + cloth[o + 1u].xyz)) + v.share.w);
  // Which way the drives look, and how hard they push: as the strands (petrova-points.wgsl).
  let to = normalize(v.eye.xyz - middle); let face = way * select(1.0, -1.0, f < cloth[o + 1u].w); let turn = 1.0 + dot(face, to); let push = smoothstep(0.0, 0.05, abs(f - cloth[o + 1u].w));
  let light = head.x * lump * select(v.flow.w * v.shine.y, v.flow.z * v.shine.x, head.w > 0.5) * push * 0.0596831 * turn * turn / max(wide * (sqrt(max(near, 0.0)) + 0.02), 1e-6);
  // The strands take over where a tuft is a few pixels wide.
  let px = here.w * v.right.w / max(length(v.eye.xyz - middle), 1e-3); let shown = v.eye.w * smoothstep(1.0, 4.0, px);
  var x: array<f32, MOST>; var y: array<f32, MOST>; var at = vec2f(0.0); var mean = vec2f(0.0); let step = 2.0 / f32(cols - 1u);
  for (var j = 0u; j < cols; j++) { let s = f32(j) * step - 1.0; var a = first; for (var i = 0u; i < 10u; i++) { let w = cloth[o + FOLDS + i]; a += ease * w.x * sin(w.y * s + w.z * l + w.w); } at += step * vec2f(cos(a), sin(a)); x[j] = at.x; y[j] = at.y; mean += at / f32(cols); }
  for (var j = 0u; j < cols; j++) {
    let s = f32(j) * step - 1.0; var q = -0.3; for (var i = 0u; i < 14u; i++) { let a = cloth[o + STREAKS + 2u * i]; let b = cloth[o + STREAKS + 2u * i + 1u]; q += a.x * sin(a.y * s + a.z + 0.5 * sin(l * a.w + b.x)); }
    q -= 0.26136; for (var i = 0u; i < 9u; i++) { let w = cloth[o + GUSTS + i]; q += w.x * sin(l * w.y + w.z * s + w.w); }
    // Blazes: rare thick places, long and narrow, that go with the cells.
    var blaze = 1.0; for (var i = 0u; i < 2u; i++) { let w = cloth[o + BLAZES + i]; let e = (s - w.x - 0.25 * sin(l / 9.0 + w.z)) / 0.20; blaze += v.flow.y * exp(-min(e * e, 60.0)) * pow(max(0.5 + 0.5 * cos(l * w.y + w.w), 1e-6), 40.0); }
    let place = middle + wide * ((x[j] - mean.x) * e1 + (y[j] - mean.y) * e2);
    laid[(c * u32(v.net.x) + id.x) * cols + j] = vec4f(place - v.eye.xyz, light * shown * exp(q) * blaze * smoothstep(0.0, 0.35, 1.0 - abs(s)));
  }
}
