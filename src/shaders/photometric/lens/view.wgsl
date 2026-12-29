// The picture through bent or moving space: for each pixel where its light comes from, by the one ray of its kind (`bent_ray`), and the galaxy's sky read there. Written into a layer the body trace puts behind the balls
// (src/photometric/lens/view.ts). `bent_ray` is given by a part: path.wgsl, cluster.wgsl, or one of observer.wgsl's three; `far_light` by the far sky.
struct BentView {
  right: vec4f, up: vec4f, fwd: vec4f,      // the picture's axes on those of the ray; w: width, height, and tangent of a pixel
  x: vec4f, y: vec4f, z: vec4f,             // the ray's axes on the scene's; w: how much of the shift of colour and of the beaming shows (0 to 1), first row
  eye: vec4f, white: vec4f,                 // of the ray, its units; white: light a steradian of brightness 1 at 5800 K; w: rays a pixel's side
}
struct BentRay { dir: vec3f, g: f32, own: vec3f, state: u32, clear: f32 }   // g: frequency seen over sent; own: light a steradian, seen, before any sky; clear: share of the sky's light that is let through
const BENT_DARK = 0u; const BENT_SKY = 1u; const BENT_OWN = 2u; const BENT_OTHER = 3u;   // other: stars alone behind it, hotter than ours
@group(0) @binding(0) var<uniform> view: BentView;
@group(0) @binding(1) var bent_out: texture_storage_2d<rgba32uint, write>;   // light a steradian, the bits of 32-bit numbers; w: rays that saw nothing, a share
@group(0) @binding(2) var<storage, read> bent_heat: array<vec4f>;             // ln of black body light by ln of temperature, 300 K to 3e8 K, in the bands in use
// #sky @group(0) @binding(4) var<storage, read> star_cell: array<u32>;               // first star of each cell of an even net in longitude and height
// #sky @group(0) @binding(5) var<storage, read> star_list: array<vec4f>;              // in twos: direction on the scene's axes and distance, scene units; light in each band, nMgy, and how much of the dust before it is still to be taken
@group(0) @binding(3) var<storage, read> bent_slide: array<vec4f>;            // how light of a colour changes as its spectrum slides (lens/slide.ts)
fn heat(T: f32) -> vec3f { let x = clamp(log(max(T, 300.0) / 300.0) / 13.815511, 0.0, 1.0) * 2047.0; let i = min(u32(x), 2046u); return exp(mix(bent_heat[i].xyz, bent_heat[i + 1u].xyz, x - f32(i))); }
fn glow(T: f32, g: f32) -> vec3f { return heat(T * g) / heat(5800.0); }
const SLIDE_COLOURS = 64u; const SLIDE_STEPS = 49u; const SLIDE_MOST = 6.0;
// Light of the galaxy, its spectrum slid by gc: the ratio between the engine's own band tables at two redshifts, for the mix of stars and dust that has this colour. Without gain.
fn slid(l: vec3f, gc: f32) -> vec3f {
  let head = bent_slide[0]; let c = clamp((log(max(l.x, 1e-30) / max(l.z, 1e-30)) - head.x) / head.y, 0.0, 1.0) * f32(SLIDE_COLOURS - 1u); let k = clamp((log2(max(gc, 1e-6)) + SLIDE_MOST) / (2.0 * SLIDE_MOST), 0.0, 1.0) * f32(SLIDE_STEPS - 1u);
  let i = min(u32(c), SLIDE_COLOURS - 2u); let j = min(u32(k), SLIDE_STEPS - 2u); let o = 1u + j * SLIDE_COLOURS + i; let f = c - f32(i);
  return l * exp(mix(mix(bent_slide[o].xyz, bent_slide[o + 1u].xyz, f), mix(bent_slide[o + SLIDE_COLOURS].xyz, bent_slide[o + SLIDE_COLOURS + 1u].xyz, f), k - f32(j)));
}
// #sky // Every star near this pixel's place on the sky, drawn as a round dot on the SCREEN, its light spread over the dot, so nothing is lost however the sky is bent (star_sky of the relativity study's live.wgsl;
// #sky // its stars were black bodies, here each has the light the galaxy gives it). A, B: how the place on the sky moves for one pixel right and down. Light a steradian of SKY.
// #sky fn star_sky(q: vec3f, A: vec3f, B: vec3f, gc: f32) -> vec3f {
// #sky   let aa = dot(A, A); let bb = dot(B, B); let ab = dot(A, B); let det = max(aa * bb - ab * ab, 1e-30);
// #sky   let y0 = (1.0 - q.z) * 64.0; let x0 = (atan2(q.y, q.x) / 6.2831853 + 0.5) * 256.0; let flat_ = max(sqrt(1.0 - q.z * q.z), 0.02);
// #sky   let rx = clamp(2.2 * sqrt(aa + bb) / flat_ * 40.74, 0.0, 3.0); let ry = clamp(2.2 * sqrt(aa + bb) * flat_ * 64.0, 0.0, 2.0); var o = vec3f(0.0);
// #sky   for (var j = i32(floor(y0 - ry)); j <= i32(floor(y0 + ry)); j++) {
// #sky     if (j < 0 || j > 127) { continue; }
// #sky     for (var i = i32(floor(x0 - rx)); i <= i32(floor(x0 + rx)); i++) {
// #sky       let c = u32(j) * 256u + u32((i + 256) % 256);
// #sky       for (var s = star_cell[c]; s < star_cell[c + 1u]; s++) {
// #sky         let S = star_list[s * 2u]; let d = S.xyz - q; let p = dot(d, A); let r = dot(d, B); let u = vec2f(p * bb - r * ab, r * aa - p * ab) / det; let e = dot(u, u);
// #sky         if (e > 5.0) { continue; }
// #sky         o += slid(star_list[s * 2u + 1u].xyz * mix(vec3f(1.0), far_veil(S.xyz, S.w), star_list[s * 2u + 1u].w), gc) * exp(-1.6 * e) * (1.6 / 3.14159265);
// #sky       }
// #sky     }
// #sky   }
// #sky   return o / sqrt(det);
// #sky }
// #sky fn to_sky(v: vec3f) -> vec3f { return v.x * view.x.xyz + v.y * view.y.xyz + v.z * view.z.xyz; }
// #sky fn neighbour_at(at: vec2f) -> BentRay { let p = vec2f(at.x - 0.5 * view.right.w, 0.5 * view.up.w - at.y) * view.fwd.w; return bent_way(p, normalize(view.fwd.xyz + p.x * view.right.xyz + p.y * view.up.xyz)); }   // where alone, without light
fn way_at(at: vec2f) -> BentRay { let p = vec2f(at.x - 0.5 * view.right.w, 0.5 * view.up.w - at.y) * view.fwd.w; return bent_ray(p, normalize(view.fwd.xyz + p.x * view.right.xyz + p.y * view.up.xyz)); }
@compute @workgroup_size(8, 4)
fn bent_main(@builtin(global_invocation_id) g: vec3u) {
  let id = vec2u(g.x, g.y + u32(view.z.w)); if (f32(id.x) >= view.right.w || f32(id.y) >= view.up.w) { return; }
  let n = u32(view.white.w); var sum = vec4f(0.0);
  for (var k = 0u; k < n * n; k++) {
    let r = way_at(vec2f(id) + (vec2f(f32(k % n), f32(k / n)) + 0.5) / f32(n));
    if (r.state == BENT_DARK) { sum.w += 1.0; continue; }
    sum += vec4f(r.own, 0.0); if (r.state != BENT_SKY) { continue; }
    // #sky let gc = pow(r.g, view.x.w); sum += vec4f(r.clear * slid(far_light(to_sky(r.dir)).light, gc) * pow(r.g, 4.0 * view.y.w) / gc, 0.0);
  }
  sum /= f32(n * n);
  // #sky let r = way_at(vec2f(id) + 0.5);
  // #sky if ((r.state == BENT_SKY || r.state == BENT_OTHER) && r.clear > 1e-4) {
  // #sky   // the neighbour before it at the last column and row, so that none is asked for outside the picture
  // #sky   let on = select(vec2f(1.0), vec2f(-1.0), vec2f(id) + 1.5 > vec2f(view.right.w, view.up.w)); let a = neighbour_at(vec2f(id) + 0.5 + vec2f(on.x, 0.0)); let b = neighbour_at(vec2f(id) + 0.5 + vec2f(0.0, on.y)); let q = to_sky(r.dir); let A = (to_sky(a.dir) - q) * on.x; let B = (to_sky(b.dir) - q) * on.y;
  // #sky   // where the sky is squeezed so far that a pixel holds many stars, they are too many and too thin to tell
  // #sky   if (a.state == r.state && b.state == r.state && max(dot(A, A), dot(B, B)) < 1.6e-3 && min(dot(A, A), dot(B, B)) > 0.0) { let gc = pow(r.g, view.x.w); sum += vec4f(r.clear * star_sky(q, A, B, gc) * select(vec3f(1.0), glow(11000.0, 1.0) / glow(11000.0, 1.0).y, r.state == BENT_OTHER) * pow(r.g, 4.0 * view.y.w) / gc, 0.0); }
  // #sky }
  textureStore(bent_out, id, bitcast<vec4u>(sum));
}
