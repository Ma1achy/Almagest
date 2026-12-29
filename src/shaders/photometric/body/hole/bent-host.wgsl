// March of the disc along bent rays into a layer of its own, which the body trace then puts before or behind the balls (hole/look.wgsl).
struct View { eye: vec3f, w: f32, right: vec3f, h: f32, up: vec3f, pixel: f32, fwd: vec3f, reach: f32, step: f32, depth: f32, row: u32, first: u32, unit: vec3f, rays: f32, frame: u32, finest: f32, aside: vec2f }     // rays: a pixel; 0: by how far apart they land. finest: that of the kind. aside: of the middle of the picture, pixels. unit: of the light in memory, a power of two a channel, fixed by record and band
@group(0) @binding(6) var<uniform> view: View;
@group(0) @binding(7) var seen: texture_storage_2d<rgba32uint, write>;   // light over its unit and share let through as half floats, then the distance of the light, GM/c^2 (0: none), whole
const RAYS_RING = 12u;   // for the few texels on the shadow's edge, where all further images of the disc lie, thinner than a texel
const RAYS_MOST = 4.0;   // a texel: with the layer's size it bounds what a layer costs (body/hole/layer.ts)
fn light_put(l: vec3f, unit: vec3f) -> vec3f { return min(l / unit, vec3f(65504.0)); }
// Where a ray's steps begin, even among neighbours (interleaved gradient noise, Jimenez 2014): all alike show stripes, and plain chance clumps to grain
fn dither(p: vec2u) -> f32 { return fract(52.9829189 * fract(dot(vec2f(p & vec2u(4095u)), vec2f(0.06711056, 0.00583715)))); }
fn chance(s: ptr<function, u32>) -> f32 { *s = *s * 1664525u + 1013904223u; return f32((*s >> 8u) & 0xffffu) / 65536.0; }
fn view_top() -> f32 { return hole_disc_reach(view.row); }
struct Ray1 { light: vec3f, through: f32, reads: f32, looks: f32, at: f32, cap: f32, need: f32, toward: f32 }
// how many rays a pixel needs where this one meets the medium: one for each `finest` of ground, in each direction; the first ray finds it, the kind and the lens say it
fn needs(path: Path, phi: f32) -> f32 { let s = max(ray_spread(path, phi, view.pixel) / view.finest, vec2f(1.0)); return s.x * s.y; }
fn one(id: vec2u, d: vec3f) -> Ray1 {
  let path = ray_path(view.eye, d); var need = 1.0; var I = vec3f(0.0); var T = 1.0; var phi = 0.0; var reads = 0.0; var looks = 0.0; var at = 0.0; var most = 0.0; var len = 0.05; var inside = false; var was: Medium; var here: Way; var cap = 1.0; var depth = 0.0; var luck = (id.x * 1973u) ^ (id.y * 9277u) ^ 26699u;
  for (var it = 0; it < select(600, 6000, HD_WHOLE); it++) {
    if (phi >= path.all || T < 1e-3) { cap = 0.0; break; }
    if (!inside) {                                                       // empty so far: the longest piece in which there can be no gas
      let to = min(phi + len, path.all); let a = ray_at(path, phi); let b = ray_at(path, to); let bow = 0.5 * (to - phi) * (to - phi) * max(length(a.p), length(b.p)) * 0.5; looks += 1.0;
      if (length(a.p) > view.reach && length(b.p) > view.reach && len < 0.3 && dot(a.d, a.p) * dot(b.d, b.p) > 0.0) { phi = to; len = min(len * 2.0, 0.3); continue; }
      if (hole_disc_most(view.row, 0.5 * (a.p + b.p), 0.5 * abs(a.p - b.p) + bow).x <= 0.0) { phi = to; len = min(len * 2.0, 0.3); continue; }
      // short in angle and in space: a ray straight at the hole sweeps next to no angle on its whole way
      if (len > 1e-6 && (len > 0.004 || length(b.p - a.p) > 0.03 * length(b.p))) { len = 0.5 * min(len, to - phi); continue; } inside = true; here = a; was = hole_disc_at(view.row, a, view.pixel * (a.delay + path.r0)); reads += 1.0; if (T > 0.01) { need = max(need, needs(path, phi)); }
    }
    if (HD_WHOLE) {
      // The study's own walk (march.py, disc_march): a quarter of the record's stride a step, half that in the thin skin until the ray is absorbed; the gas is met at a chance place inside the step,
      // read no finer than 0.28 of its length, and lightly on first touch. A ray is as wide as its share of the pixel. A straight line between two ends would fill the gaps between threads.
      let w = hole_disc_walk(view.row, here); let how = hole_disc_how(view.row); var s = min(how.x * w.x * select(0.12, 0.25, w.y < 1.2 || w.y > 4.5 || depth > 1.0) / max(w.z, 1e-6), 0.02);
      s = min(s, 0.012 / max(abs(dot(here.d, here.p)) / dot(here.p, here.p) * here.rate, 1e-6));      // in or out by no more than 0.012 of the radius: a strand is .015 to .03 wide (ray.rs, FLAT)
      if (w.y > view_top()) { s = min(max(0.5 * (w.y - view_top()) * w.x, 0.2 * w.x) / max(w.z, 1e-6), 0.02); }
      if (reads < 1.5) { s *= 0.2 + 0.8 * dither(id); }
      for (var k = 0u; k < 9u; k++) {
        let c = chance(&luck); let ph = min(phi + max(s, 1e-6) * (0.1 + 0.8 * c), path.all); let x = ray_at(path, ph); let run = max(s, 1e-6) * x.rate;
        let m = hole_disc_at(view.row, x, max(view.pixel / sqrt(RAYS_MOST) * max(x.delay + path.r0, 0.0), 0.28 * run)); reads += 1.0; if (m.ext.x <= 0.0) { break; }
        let dt = m.ext.x * run; let most_dt = min(how.y, 0.05 + 0.4 * depth); if (dt > most_dt && depth < 4.0 && k < 8u) { s *= max(0.7 * most_dt / dt, 0.3); continue; }
        let E = exp(-dt); let add = T * (1.0 - E) * m.glow / m.ext; I += add; T *= E; depth += dt; if (add.y > most) { most = add.y; at = x.delay + path.r0; } break;
      }
      phi = min(phi + max(s, 1e-6), path.all); here = ray_at(path, phi);
      if (w.y > view_top() && hole_disc_most(view.row, here.p, vec3f(0.02 * length(here.p))).x <= 0.0) { inside = false; len = 0.01; }
      continue;
    }
    let r = length(here.p); let ds = here.rate; let fp = view.pixel * max(here.delay + path.r0, 0.0); var s = view.step * hole_disc_stride(view.row, here, fp) / ds; if (was.ext.x > 0.0) { s = min(s, 2.0 * view.depth / (was.ext.x * ds)); }
    if (reads < 1.5) { s *= 0.1 + 0.9 * dither(id); } let to = min(phi + max(s, 1e-5), path.all); let next = ray_at(path, to);
    // as coarse as the pixel is wide, or four times as the step goes across the strands: finer peaks, met by chance, show as grain or stripes, and a ray across many strands sees their mean anyway
    let across = (to - phi) * ds * hole_disc_across(view.row, next) * r * 4.0; let m = hole_disc_at(view.row, next, max(view.pixel * (next.delay + path.r0), select(across, 0.28 * (to - phi) * ds, HD_WHOLE))); reads += 1.0;
    let ds1 = next.rate; let dt = 0.5 * (was.ext.x * ds + m.ext.x * ds1) * (to - phi);
    if (dt > 1e-6) { let ca = was.glow / max(was.ext, vec3f(1e-20)); let cb = m.glow / max(m.ext, vec3f(1e-20)); let E = exp(-dt); let z = select((1.0 - E) / dt, 1.0 - 0.5 * dt, dt < 0.02);
      let add = T * (select(ca, cb, was.ext.x <= 0.0) * (z - E) + select(cb, ca, m.ext.x <= 0.0) * (1.0 - z)); I += add; T *= E; if (add.y > most) { most = add.y; at = next.delay + path.r0; } }
    if (was.ext.x <= 0.0 && m.ext.x <= 0.0 && hole_disc_most(view.row, next.p, vec3f(0.02 * r)).x <= 0.0) { inside = false; len = 0.01; } phi = to; was = m; here = next;
  }
  // #sky
  if (path.falls) { T = 0.0; }                                            // nothing shines through the hole
  return Ray1(I, T, reads, looks, at, cap, need, path.row);
}
fn look(at: vec2f) -> vec3f { return normalize(view.fwd + view.pixel * (at.x * view.right + at.y * view.up)); }
@compute @workgroup_size(8, 4)
fn bent(@builtin(global_invocation_id) g: vec3u) {
  let id = g.xy + vec2u(view.first >> 16u, view.first & 0xffffu);   // the piece's first texel: column above, row below if (id.x >= u32(view.w) || id.y >= u32(view.h)) { return; }
  let mid = vec2f(f32(id.x) + 0.5 - 0.5 * view.w, 0.5 * view.h - f32(id.y) - 0.5) + view.aside; let salt = view.frame * vec2u(7919u, 104729u);
  let first = one(id + salt, look(mid)); var o = first; let need = select(view.rays, select(first.need, max(first.need, RAYS_MOST), HD_WHOLE), view.rays <= 0.0);   // read whole, a ray keeps threads down to its share of the pixel (above): with fewer rays than that they are met by chance and show as grain
  // any number of rays from 1 up, not whole ones only: the last counts by what is left over, so nothing steps while a disc comes nearer
  let count = clamp(need, 1.0, RAYS_MOST); let n = u32(ceil(count));
  // Its first ray may miss a ring thinner than itself, so the shadow's edge is looked for, not found by chance.
  let edge = abs(acos(clamp(dot(look(mid), -normalize(view.eye)), -1.0, 1.0)) - path_edge(1.0 / length(view.eye))) < 1.5 * view.pixel;
  if (need <= 16.0 && !edge) {
    o.light /= count; o.through /= count;
    for (var k = 1u; k < n; k++) {
      let part = min(count - f32(k), 1.0) / count; let at = fract(vec2f(0.5) + f32(k) * vec2f(0.7548776662466927, 0.5698402909980532)) - 0.5;      // spread evenly however many there are (Roberts 2018)
      let a = one(id + vec2u(k * 193u, k * 389u) + salt, look(mid + at)); o.light += part * a.light; o.through += part * a.through; o.reads += a.reads; o.looks += a.looks; o.cap = max(o.cap, a.cap);
    }
  } else {
    // a pixel that holds whole images of the disc, each thinner than the last: rays even in where they land, each counted by the share of the pixel it stands for
    let p = ray_path(view.eye, look(mid)); let away = normalize(look(mid) - dot(look(mid), -p.e1) * -p.e1); let a0 = acos(clamp(dot(look(mid), -p.e1), -1.0, 1.0)); let lo = path_place(p, a0 - 0.5 * view.pixel); let hi = path_place(p, a0 + 0.5 * view.pixel);
    o.light = vec3f(0.0); o.through = 0.0; var all = 0.0;
    let rays = select(u32(RAYS_MOST), RAYS_RING, edge);
    for (var k = 0u; k < rays; k++) {
      let at = path_angle(p, mix(lo, hi, (f32(k) + 0.5) / f32(rays))); let side = (fract(0.5 + f32(k) * 0.6180339887) - 0.5) * view.pixel;
      let a = one(id + vec2u(k * 193u, k * 389u) + salt, normalize(-p.e1 * cos(at.x) + sin(at.x) * away + side * cross(p.e1, away))); o.light += at.y * a.light; o.through += at.y * a.through; all += at.y; o.reads += a.reads; o.looks += a.looks; o.cap = max(o.cap, a.cap);
    }
    o.light /= all; o.through /= all;
  }
  let put = light_put(o.light, view.unit);
  textureStore(seen, id, vec4u(pack2x16float(put.xy), pack2x16float(vec2f(put.z, o.through)), bitcast<u32>(max(o.at, 0.0)), 0u));
}
