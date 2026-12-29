// #import ./packed-light.wgsl
// #import ./opening.wgsl
// What a real lens leaves out of focus (observe/focus.ts, gpu/focus.ts), in linear light, before the telescope, the meter, film and grain.
// Every pixel's light goes evenly over the disc that a thin lens makes of its depth. Discs of one size are laid down where the picture is as coarse as they allow, so a wide one costs
// no more than a narrow one, and no texel of it is left out: a star comes out as an even disc with all of its light. What lies behind the sharp plane and what lies before it are kept apart.
struct Lens {
  size: vec2f, stride: f32, packs: f32,
  focal_px: f32, width_m: f32, focal_m: f32, ratio: f32,
  how: f32, focus_m: f32, at: vec2f,
  blades: f32, corner: f32, widest: f32, share: f32,
  reads: f32, least: f32, curve: f32, turn: f32,
  ring: f32, rim_px: f32, own: f32, spare: f32,   // own: the stamps are those of a telescope's pupil, made elsewhere
}
// What the first two passes find, for the others and for the page (readFocus).
struct Found {
  opening: Opening,
  most: f32,       // radius of the largest disc in the picture, pixels
  unit: f32,       // light is multiplied by it
  spare: vec2f,
}
struct Tally { near: atomic<u32>, far: atomic<u32>, bright: atomic<u32>, logs: atomic<i32>, lit: atomic<u32>, bins: array<atomic<u32>, 64>, parts: array<atomic<u32>, 64> }
const LEVELS = 6u;
const BASE = 3.;
const REACH = 6;
const SIDE = 13;
const ROWS = 28u;
const GROUP = 8;
const WIDE = 20;   // GROUP + 2 REACH

@group(0) @binding(0) var<uniform> lens: Lens;
@group(0) @binding(1) var<storage, read_write> light: array<u32>;
@group(0) @binding(2) var way: texture_2d<f32>;                      // km along each ray, 0: nothing is there
@group(0) @binding(3) var<storage, read_write> found: Found;
@group(0) @binding(4) var<storage, read_write> tally: Tally;
@group(0) @binding(5) var<storage, read_write> works: array<u32>;    // dispatches of what follows
@group(0) @binding(6) var<storage, read> metered: array<f32>;
@group(0) @binding(7) var<uniform> level: vec4u;                     // which; its size in texels of the picture that hold light
@group(0) @binding(8) var behind_in: texture_2d<f32>;
@group(0) @binding(9) var before_in: texture_2d<f32>;
@group(0) @binding(10) var radii_in: texture_2d<f32>;
@group(0) @binding(11) var behind_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(12) var before_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(13) var radii_out: texture_storage_2d<rg32float, write>;
@group(0) @binding(14) var<storage, read_write> stamp: array<f32>;   // ROWS stamps of 169 texels, for each quarter of a texel of radius: the share of a point's light that each gets
@group(0) @binding(15) var even: sampler;

fn light_at(p: vec2u) -> vec3f {
  let i = p.y * u32(lens.stride) + p.x;
  if (lens.packs > .5) { return unpack_light(light[i]); }
  return max(vec3f(bitcast<f32>(light[4u * i]), bitcast<f32>(light[4u * i + 1u]), bitcast<f32>(light[4u * i + 2u])), vec3f(0.));
}
// 1/m along the view; 0 where nothing is.
fn nearness(p: vec2u) -> f32 {
  let d = textureLoad(way, p, 0).x;
  if (d <= 0.) { return 0.; }
  let r = (vec2f(p) + .5 - .5 * lens.size) / lens.focal_px;
  return sqrt(1. + dot(r, r)) / (1000. * d);
}

var<workgroup> g_near: atomic<u32>;
var<workgroup> g_far: atomic<u32>;
var<workgroup> g_bright: atomic<u32>;
var<workgroup> g_logs: atomic<i32>;
var<workgroup> g_lit: atomic<u32>;
// The nearest and the farthest thing, how bright the light is, and what stands where the lens looks.
@compute @workgroup_size(8, 8) fn focus_find(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (all(id.xy < vec2u(lens.size))) {
    let n = nearness(id.xy);
    // Positive numbers stand in the order of their bits.
    atomicMax(&g_near, bitcast<u32>(n));
    atomicMax(&g_far, 0x7f000000u - bitcast<u32>(n));
    let c = light_at(id.xy);
    let y = max(c.x, max(c.y, c.z));
    if (y > 1e-30 && y < 1e30) { atomicMax(&g_bright, bitcast<u32>(y)); atomicAdd(&g_logs, i32(8. * log2(y))); atomicAdd(&g_lit, 1u); }
    if (lens.how < .5 && distance(vec2f(id.xy) + .5, lens.at) < max(.025 * lens.size.y, 2.)) {
      let s = clamp(3. * (log2(1. / max(n, 1e-6)) + 6.), 0., 62.99);
      let b = select(u32(s), 63u, n < 1e-5);
      atomicAdd(&tally.bins[b], 1u);
      atomicAdd(&tally.parts[b], u32(255. * fract(s)));
    }
  }
  workgroupBarrier();
  if (lane == 0u) {
    atomicMax(&tally.near, atomicLoad(&g_near));
    atomicMax(&tally.far, atomicLoad(&g_far));
    atomicMax(&tally.bright, atomicLoad(&g_bright));
    atomicAdd(&tally.logs, atomicLoad(&g_logs) / 8);
    atomicAdd(&tally.lit, atomicLoad(&g_lit));
  }
}
// Of what stands where the lens looks, the nearest that fills a quarter: a flower before a hill, not a blade of grass that crosses.
fn seen_there() -> f32 {
  var all = 0u;
  for (var i = 0u; i < 64u; i++) { all += atomicLoad(&tally.bins[i]); }
  var sum = 0u;
  for (var i = 0u; i < 63u; i++) {
    let n = atomicLoad(&tally.bins[i]);
    sum += n;
    if (n > 0u && 4u * sum >= all) { return exp2(-((f32(i) + f32(atomicLoad(&tally.parts[i])) / (255. * f32(n))) / 3. - 6.)); }
  }
  return 0.;
}
@compute @workgroup_size(1) fn focus_set() {
  var ratio = lens.ratio;
  if (lens.width_m <= 0. && ratio <= 0.) { ratio = metered[u32(lens.reads)]; }
  // Before the meter has read anything the lens is wide open.
  if (!(ratio >= .3 && ratio < 1e4)) { ratio = lens.widest; }
  let width = select(lens.focal_m / max(ratio, .3), lens.width_m, lens.width_m > 0.);
  var focus = select(0., 1. / max(lens.focus_m, 1e-3), lens.how > .5 && lens.how < 1.5);
  if (lens.how < .5) { focus = seen_there(); }
  if (lens.how < .5) { focus = mix(found.opening.sharp, focus, lens.share); }
  let near = bitcast<f32>(atomicLoad(&tally.near));
  let far = bitcast<f32>(0x7f000000u - atomicLoad(&tally.far));
  let most = .5 * lens.focal_px * width * max(abs(near - focus), abs(far - focus));
  let lit = atomicLoad(&tally.lit);
  let mean = f32(atomicLoad(&tally.logs)) / f32(max(lit, 1u)) ;
  // Half floats hold thirty stops: the mean light at 1, or lower where a sun or a star stands so far over it, down to twelve stops.
  let bright = log2(max(bitcast<f32>(atomicLoad(&tally.bright)), 1e-30));
  let falls = clamp(15.8 - (bright - mean), -12., 0.);
  // The twin of observe/focus.ts `openingOf`.
  var stop = 1.;
  var shut = 1.;
  if (lens.widest > 0. && ratio > 0.) {
    stop = lens.widest / ratio;
    if (lens.blades > 2.5) { shut = clamp((ratio / lens.widest - 1.) / (lens_flat(lens.blades) / cos(3.14159265 / lens.blades) - 1.), 0., 1.); } else { shut = 0.; }
  }
  let lost = select(0., min(1.5707963 * (1. - exp2(-lens.corner * stop * stop * stop * stop)), 1.4), lens.width_m <= 0.);
  found = Found(Opening(width, focus, lens.focal_px, shut, lens.blades, lens.curve, lens.turn, lens.ring, lost * lens.size / length(lens.size), lens.rim_px * stop * stop * stop, ratio), most, exp2(falls - mean), vec2f(0.));
  // Four numbers a dispatch: apart, coarser 1 to 5, spread 0 to 5, together.
  let on = 2. * most >= lens.least && lit > 0u;
  let size = vec2u(lens.size);
  for (var i = 0u; i < 2u * LEVELS + 1u; i++) {
    let l = select(select(i - LEVELS, i, i < LEVELS), 0u, i == 2u * LEVELS);
    // The next coarser picture is wanted as soon as the largest disc begins to go over to it.
    let wanted = on && (l == 0u || most > BASE * exp2(f32(l) - 1.));
    let n = ((size + (1u << l) - 1u) >> vec2u(l)) + 7u;
    works[4u * i] = select(0u, n.x / 8u, wanted);
    works[4u * i + 1u] = select(0u, n.y / 8u, wanted);
    works[4u * i + 2u] = 1u;
  }
  atomicStore(&tally.near, 0u); atomicStore(&tally.far, 0u); atomicStore(&tally.bright, 0u); atomicStore(&tally.logs, 0); atomicStore(&tally.lit, 0u);
  for (var i = 0u; i < 64u; i++) { atomicStore(&tally.bins[i], 0u); atomicStore(&tally.parts[i], 0u); }
}

// The stamps of this opening: opening.wgsl laid on texels, each row made to sum to 1.
@compute @workgroup_size(28) fn focus_stamp(@builtin(local_invocation_index) row: u32) {
  if (lens.own > .5) { return; }
  let r = .25 * f32(row);
  var sum = 0.;
  for (var k = 0; k < SIDE * SIDE; k++) {
    let v = vec2f(vec2i(k % SIDE, k / SIDE) - REACH);
    let in_ = max(clamp(r + .5 - lens_out(found.opening, v), 0., 1.) - lens_hole(found.opening, length(v), r), 0.);
    stamp[row * 169u + u32(k)] = in_;
    sum += in_;
  }
  for (var k = 0u; k < 169u; k++) { stamp[row * 169u + k] /= max(sum, 1e-6); }
}
// Radius of a pixel's disc, pixels; under 0: before the sharp plane.
fn disc_px(p: vec2u) -> f32 { return .5 * lens.focal_px * found.opening.width_m * (found.opening.sharp - nearness(p)); }
// How much of a pixel goes through the discs; the rest of it is sharp and stays as it is.
fn goes(r: f32) -> f32 { return smoothstep(.25, .75, abs(r)); }
@compute @workgroup_size(8, 8) fn focus_apart(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(lens.size))) { return; }
  let r = disc_px(id.xy);
  let w = goes(r);
  let c = vec4f(min(light_at(id.xy) * found.unit, vec3f(6e4)), 1.) * w;
  textureStore(behind_out, id.xy, select(vec4f(0.), c, r > 0.));
  textureStore(before_out, id.xy, select(vec4f(0.), c, r < 0.));
  textureStore(radii_out, id.xy, vec4f(select(vec2f(0., -r), vec2f(r, 0.), r > 0.) * w, 0., 0.));
}
@compute @workgroup_size(8, 8) fn focus_coarser(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= level.yz)) { return; }
  let last = (vec2i(lens.size) + (1i << (level.x - 1u)) - 1) / (1i << (level.x - 1u)) - 1;
  var a = vec4f(0.);
  var b = vec4f(0.);
  var r = vec2f(0.);
  for (var k = 0; k < 4; k++) {
    let q = min(2 * vec2i(id.xy) + vec2i(k & 1, k >> 1u), last);
    a += .25 * textureLoad(behind_in, q, 0);
    b += .25 * textureLoad(before_in, q, 0);
    r += .25 * textureLoad(radii_in, q, 0).xy;
  }
  textureStore(behind_out, id.xy, a);
  textureStore(before_out, id.xy, b);
  textureStore(radii_out, id.xy, vec4f(r, 0., 0.));
}

fn stamped(r: f32, k: u32) -> f32 { let x = 4. * r; let i = min(u32(x), ROWS - 2u); return mix(stamp[i * 169u + k], stamp[(i + 1u) * 169u + k], x - f32(i)); }
var<workgroup> w_behind: array<vec2u, 400>;
var<workgroup> w_before: array<vec2u, 400>;
var<workgroup> w_radii: array<vec2f, 400>;
var<workgroup> w_any: atomic<u32>;
// The share of a disc of this radius, in pixels, that this level lays down: each size goes over from one level to the next by its logarithm.
fn takes(r: f32) -> f32 {
  let t = clamp(log2(max(r, 1e-3) / BASE), 0., f32(LEVELS) - 1.);
  return max(1. - abs(t - f32(level.x)), 0.);
}
@compute @workgroup_size(8, 8) fn focus_spread(@builtin(global_invocation_id) id: vec3u, @builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) at: vec3u, @builtin(local_invocation_index) lane: u32) {
  let scale = exp2(f32(level.x));
  let last = vec2i(level.yz) - 1;
  // Each lane brings its share of the 20 x 20 texels round the group.
  for (var i = lane; i < 400u; i += 64u) {
    let q = clamp(vec2i(group.xy) * GROUP - REACH + vec2i(i32(i) % WIDE, i32(i) / WIDE), vec2i(0), last);
    let a = textureLoad(behind_in, q, 0);
    let b = textureLoad(before_in, q, 0);
    var r = textureLoad(radii_in, q, 0).xy / max(vec2f(a.w, b.w), vec2f(1e-6));
    let t = vec2f(takes(r.x), takes(r.y)) * step(vec2f(1e-5), vec2f(a.w, b.w));
    r = min(r / scale, vec2f(f32(REACH)));
    let near = a * t.x;
    let far = b * t.y;
    w_behind[i] = vec2u(pack2x16float(near.xy), pack2x16float(near.zw));
    w_before[i] = vec2u(pack2x16float(far.xy), pack2x16float(far.zw));
    w_radii[i] = select(vec2f(-1.), r, t > vec2f(0.));
    if (any(t > vec2f(0.))) { atomicOr(&w_any, 1u); }
  }
  workgroupBarrier();
  if (any(id.xy >= level.yz)) { return; }
  var a = vec4f(0.);
  var b = vec4f(0.);
  if (atomicLoad(&w_any) != 0u) {
    let place = ((vec2f(id.xy) + .5) * scale - .5 * lens.size) / (.5 * lens.size);
    var glass = found.opening;
    glass.rim_px /= scale;
    for (var k = 0; k < SIDE * SIDE; k++) {
      let o = vec2i(k % SIDE, k / SIDE) - REACH;
      // From the source to this texel, so the picture is read the other way round.
      let q = vec2i(at.xy) + REACH - o;
      let i = u32(q.y * WIDE + q.x);
      let r = w_radii[i];
      if (r.x < 0. && r.y < 0.) { continue; }
      let v = vec2f(o);
      if (r.x >= 0.) {
        let c = stamped(r.x, u32(k));
        if (c > 0.) { a += c * lens_cut(glass, v, r.x, place) * lens_rim(glass, v, r.x) * vec4f(unpack2x16float(w_behind[i].x), unpack2x16float(w_behind[i].y)); }
      }
      if (r.y >= 0.) {
        // Before the sharp plane the opening stands on its head.
        let c = stamped(r.y, u32(SIDE * SIDE - 1 - k));
        if (c > 0.) { b += c * lens_cut(glass, v, -r.y, place) * lens_rim(glass, v, -r.y) * vec4f(unpack2x16float(w_before[i].x), unpack2x16float(w_before[i].y)); }
      }
    }
  }
  textureStore(behind_out, id.xy, a);
  textureStore(before_out, id.xy, b);
}

// A pixel that is sharp, with nothing blurred before it, is not written: its light stays the very same bits.
@compute @workgroup_size(8, 8) fn focus_together(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= vec2u(lens.size))) { return; }
  let r = disc_px(id.xy);
  let w = goes(r);
  let whole = vec2f(textureDimensions(behind_in));
  var a = vec4f(0.);
  var b = vec4f(0.);
  for (var l = 0u; l < LEVELS; l++) {
    if (l > 0u && found.most <= BASE * exp2(f32(l) - 1.)) { break; }
    // Not into the texels past the picture's end.
    let texel = exp2(f32(l));
    let uv = min(vec2f(id.xy) + .5, (ceil(lens.size / texel) - .5) * texel) / whole;
    a += textureSampleLevel(behind_in, even, uv, f32(l));
    b += textureSampleLevel(before_in, even, uv, f32(l));
  }
  let hides = saturate(b.w);
  if (w <= 0. && hides < 1e-3) { return; }
  let own = min(light_at(id.xy) * found.unit, vec3f(3e30));
  let blurred = a.rgb / max(a.w, 1e-4);
  // What stands behind this pixel, and whether it is known: under a near thing it is what its neighbours show of the blurred distance.
  var ground = own;
  var known = 1.;
  if (r > 0.) { ground = mix(own, blurred, w * step(1e-4, a.w)); }
  if (r < 0.) { known = 1. - w; if (a.w > 1e-3) { ground = mix(own, blurred, w); known = mix(1., saturate(a.w), w); } }
  let shown = (b.rgb / max(b.w, 1e-4) * hides + (1. - hides) * known * ground) / max(hides + (1. - hides) * known, 1e-4);
  let c = shown / found.unit;
  let i = id.y * u32(lens.stride) + id.x;
  if (lens.packs > .5) { light[i] = pack_light(c); return; }
  light[4u * i] = bitcast<u32>(c.x); light[4u * i + 1u] = bitcast<u32>(c.y); light[4u * i + 2u] = bitcast<u32>(c.z);
}
