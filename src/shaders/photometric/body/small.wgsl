// The small world in the picture (photometric/body/small.ts): the sheet nearest the eye, its pages and the inside of a cell. The place on the sheet is a small offset from the
// view's middle, worked out in double precision for the picture; no pixel ever adds it to a large number.
struct SmallPage {
  turn: vec4f,                // from the offset to the page's own turns: x = .5 + dot(turn.xy, o) + off.x
  off: vec2f, layer: vec2f,   // layer of the sheets, and texels a page is wide
  from_: vec2f, part: vec2f,  // where the page lies in its layer, and how large, as shares of it
  gain: vec3f, spare: f32,
  shift: vec3f, kind: f32,    // 0 the wide key page, 1 the next narrower one, 2 the view's own
  share: f32, there: f32, on: f32, first: f32,   // of its stage; how far it has come in; how far on to the next key; 1: its stage begins
}
struct Small {
  plane: vec3f, count: f32,   // height over the sheet along the middle ray's axis, and its change along the picture
  slide: vec4f,               // offsets, in units of the view's width
  middle: vec2f, half: vec2f, // from the sheet's own middle, in the same units, and the sheet's half width
  from_: vec2f, height: f32, near: f32,   // the ray that stands for the middle; km over the sheet; 1: a lens so near leaves nothing sharp behind the thing
  red: vec3f, cell: f32, green: vec3f, cell_w: f32, blue: vec3f, cell_h: f32,   // light of a white page in each band; share of the picture walked ray by ray, and what of its layer it fills
  open: f32, life: f32, lift: f32, open_d: f32,   // how much of the thing is seen: what lies in the ground comes out of it by width of view; 1: with those that swim; how the page was lifted
  pages: array<SmallPage, 12>,
}
@group(0) @binding(29) var<storage, read> small: Small;   // not a uniform: the trace with every part has none left (tests/unit/body-budget.test.ts)
@group(0) @binding(30) var small_sheets: texture_2d_array<f32>;   // key pages in tiles, the view's own pages, the picture of a cell

fn small_page(g: SmallPage, uv: vec2f, wide: f32) -> vec4f {
  // Seen smaller than it is, a pixel takes the mean of what it covers.
  let n = u32(clamp(ceil(wide), 1.0, 6.0));
  let edge = 0.5 / vec2f(textureDimensions(small_sheets));
  var sum = vec4f(0.0);
  for (var i = 0u; i < n * n; i++) {
    let at = (uv + (vec2f(f32(i % n), f32(i / n)) + 0.5 - 0.5 * f32(n)) / f32(n) * wide / g.layer.y) * g.part;
    sum += textureSampleLevel(small_sheets, land_smooth, g.from_ + clamp(at, edge, g.part - edge), u32(g.layer.x), 0.0);
  }
  sum /= f32(n * n);
  return vec4f(clamp(sum.rgb * g.gain + g.shift, vec3f(0.0), vec3f(1.0)), sum.a);
}
fn small_ease(x: f32) -> f32 { let t = clamp(x, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// Light of the sheet times its share of the pixel, and that share; the last: km along a ray of length 1 on the image plane.
struct SmallSeen { light: vec3f, cover: f32, far: f32 }
fn small_seen(p0: vec2f, id: vec2u) -> SmallSeen {
  var seen = SmallSeen(vec3f(0.0), 0.0, 0.0);
  let p = p0 - small.from_;
  let z = small.plane.x + dot(small.plane.yz, p);
  if (z * small.plane.x <= 1e-6 * small.plane.x * small.plane.x || small.height * z <= 0.0) { return seen; }
  let o = (small.slide.xy * p.x + small.slide.zw * p.y) / z;
  let on_sheet = small.middle + o;
  if (any(abs(on_sheet) > small.half)) { return seen; }
  let pixel = length(small.slide.xy) / abs(z) / view.focal;   // width of a pixel there, in units of the view's width
  var all = vec4f(0.0);
  var one = vec4f(0.0);
  var share = 0.0;
  for (var i = 0u; i < u32(small.count); i++) {
    let g = small.pages[i];
    if (g.first > 0.5) { all += share * one; one = vec4f(0.0); share = g.share; }
    let uv = vec2f(0.5) + vec2f(dot(g.turn.xy, o), dot(g.turn.zw, o)) + g.off;
    if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { continue; }
    let c = small_page(g, uv, pixel * length(g.turn.xy) * g.layer.y);
    var w = 1.0;
    if (g.kind > 1.5) { w = g.there; }
    else if (g.kind > 0.5) {
      // clip.py, frames: the narrower key comes in from its middle, and takes over whole before the wider one goes.
      let e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)) / 0.30;
      let m = small_ease(e);
      w = (m + (1.0 - m) * small_ease((g.on - 0.78) / 0.20)) * clamp(g.on / 0.55, 0.0, 1.0) * g.there;
    } else if (one.a == 0.0 && g.there < 1.0) { one = vec4f(c.rgb, 0.0); w = g.there; }
    one = mix(one, vec4f(c.rgb, mix(c.a, 1.0, small.near)), w);
  }
  all += share * one;
  if (small.cell > 0.0) {
    let c = textureSampleLevel(small_sheets, land_smooth, (vec2f(id) + 0.5) / view.size * vec2f(small.cell_w, small.cell_h), 4u, 0.0);
    // Past the rim of its room the page behind it has the pixel whole; without one the room's own dark goes on.
    let rim = select(1.0, c.a, small.count > 0.0);
    all += small.cell * rim * vec4f(c.rgb, 1.0);
    all = vec4f(all.rgb / max(all.a, 1e-4), 1.0);
  }
  if (small.life > 0.0) {
    // Those that swim add their light to the dark picture: it fills up what the page left, as the film of the old pictures did.
    let m = textureSampleLevel(small_sheets, land_smooth, (vec2f(id) + 0.5) / view.size * vec2f(small.cell_w, small.cell_h), 4u, 0.0).rgb;
    let white = vec3f(1.0, 0.97, 0.9);
    let v = pow(max(all.rgb, vec3f(0.0)), vec3f(1.0 / small.lift));
    all = vec4f(pow(v + max(white - v, vec3f(0.0)) * m * m, vec3f(small.lift)), all.a);
  }
  if (all.a <= 0.0) { return seen; }
  // Pages are kept as shown on a screen; the camera wants the light.
  let s = clamp(all.rgb, vec3f(0.0), vec3f(1.0));
  let light = select(pow((s + 0.055) / 1.055, vec3f(2.4)), s / 12.92, s <= vec3f(0.04045));
  seen.cover = min(all.a, 1.0) * small.open;
  seen.light = seen.cover * (small.red * light.r + small.green * light.g + small.blue * light.b);
  seen.far = small.height / z;
  return seen;
}
