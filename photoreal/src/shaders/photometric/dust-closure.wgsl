// Galaxy pages (photometric/volume/closure.ts). A page holds, for one camera,
// the light and optical depth of a few depth segments along the rays that meet
// one galaxy, or galaxies that touch, each attenuated only by the dust since
// its own front. Segments join at planes fixed in the world: parallel to the
// disc, with its dust layer between them, or facing the camera when the disc is
// edge-on. A nearby camera reads each at its own parallax and attenuates it afresh.
// All pages lie in one atlas. Positions are relative to a page's own origin, near its galaxy.
// Shared by the page march (dust-closure-march.wgsl) and the composer
// (dust-closure-read.wgsl); each sets `pg` to the page in hand.
const CL_K: u32 = 4u;

// Rotation rows with w = cx, cy, focal; at = ray origin relative to the page's, w = axial shift.
struct ClosureCam { r0: vec4f, r1: vec4f, r2: vec4f, at: vec4f }
struct ClosurePage {
  cam: ClosureCam,    // of the page
  now_at: vec4f,      // this frame's ray origin relative to the page's, w its axial shift
  cuts: vec4f,        // xyz joins along `plane` from the page's origin, front first; w how many segments (4, 2 or 1)
  plane: vec4f,       // xyz normal of the join planes, towards the camera; w weight of smooth starlight in a segment's depth
  lim: vec4f,         // x, y near and far (axial, from the origin); z 1: read light through a 3 x 3 tent; w weight while pages fade (below 0: the page before, going)
  block: vec4f,       // xy where it begins in the atlas, z its first layer, w its galaxy's place from the front
  size: vec4f,        // xy its texels, a window on its camera's half-resolution image; z, w middle of the content along this frame's rays and how far before and behind it the page must cover
  need: vec4f,        // the texels it may be read at: x0, y0, x1, y1 (exclusive); without end where the galaxy ends first
  rect: vec4f,        // the galaxy's box on this frame's half-resolution image: x0, y0, x1, y1
}
struct ClosureRay { o: vec3f, d: vec3f }
var<private> pg: ClosurePage;

// Where a texel's segment lies, in one word: the distance of what it shows, to 16 bits of the page's depth (all ones:
// nothing), then the middle of its dust beside that and the dust's spread, each as a power of two.
const CL_NONE: f32 = 1e30;
fn cl_small(x: f32) -> u32 { return u32(clamp(round(-10.0 * log2(max(abs(x), 1e-30) / (pg.lim.y - pg.lim.x))), 0.0, 127.0)); }
fn cl_large(q: u32) -> f32 { return select(0.0, (pg.lim.y - pg.lim.x) * exp2(-0.1 * f32(q)), q < 127u); }
fn cl_pack(s: f32, middle: f32, spread: f32) -> u32 {
  if (s >= CL_NONE) { return 0xffffffffu; }
  let q = u32(round(clamp((s - pg.lim.x) / (pg.lim.y - pg.lim.x), 0.0, 1.0) * 65534.0));
  return q | (cl_small(middle - s) << 16u) | (select(0u, 1u, middle < s) << 23u) | (cl_small(spread) << 24u);
}
// x that distance, y the dust's middle less it, z the dust's spread.
fn cl_unpack(w: u32) -> vec3f {
  let q = w & 0xffffu;
  if (q == 0xffffu) { return vec3f(CL_NONE, 0.0, 0.0); }
  let aside = cl_large((w >> 16u) & 127u);
  return vec3f(mix(pg.lim.x, pg.lim.y, f32(q) / 65534.0), select(aside, -aside, (w & 0x800000u) != 0u), cl_large((w >> 24u) & 127u));
}

// March texel h (integers at centres). A point near the content plus axial depth keeps f32 for a distant eye.
fn cl_ray(c: ClosureCam, h: vec2f) -> ClosureRay {
  let a = (2.0 * h + 1.0 - vec2f(c.r0.w, c.r1.w)) / c.r2.w;
  let s = c.r0.xyz * a.x + c.r1.xyz * a.y;
  return ClosureRay(c.at.xyz + s * c.at.w, s - c.r2.xyz);
}
// Front of segment j on a ray relative to the page's origin.
fn cl_cut(o: vec3f, d: vec3f, j: u32) -> f32 {
  if (j == 0u) { return pg.lim.x; }
  if (j >= u32(pg.cuts.w)) { return pg.lim.y; }
  let n = pg.plane.xyz;
  return clamp((pg.cuts[j - 1u] - dot(n, o)) / dot(n, d), pg.lim.x, pg.lim.y);
}
// Texel of a point (relative to the page's origin) in the page.
fn cl_project(p: vec3f) -> vec2f {
  let z = pg.cam.at.w - dot(p, pg.cam.r2.xyz);
  let a = vec2f(pg.cam.r0.w, pg.cam.r1.w) + pg.cam.r2.w * vec2f(dot(p, pg.cam.r0.xyz), dot(p, pg.cam.r1.xyz)) / max(z, 1e-9);
  return 0.5 * a - 0.5;
}
// Where a texel is read: past the page's edge its last ones stand, with the filter's reach inside the page.
fn cl_inside(h: vec2f) -> vec2f { return clamp(h, vec2f(1.0), max(pg.size.xy - 4.0, vec2f(1.0))); }
// The page holds this ray's content: its nearest and farthest points lie inside.
fn cl_covered(o: vec3f, d: vec3f) -> bool {
  let lo = pg.need.xy + 1.0; let hi = pg.need.zw - 4.0;
  let a = cl_project(o + d * (pg.size.z - pg.size.w));
  let b = cl_project(o + d * (pg.size.z + pg.size.w));
  return all(min(a, b) >= lo) && all(max(a, b) <= hi);
}
