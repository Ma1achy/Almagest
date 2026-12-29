// Where the light of the lamps with a view lands: LAMP_BACKS ways out of each, met with its own picture, and from every place met the light goes on (after Dachsbacher and Stamminger 2005, Reflective shadow maps).
// Each place is the mean of LAND_LOOKS looks round its way, so that it slides and does not jump when the lamp turns or moves past an edge. Once a picture; item-light.wgsl `item_back` reads the places from the end
// of the sun view. Follows on light/view-struct, light/view, light/lamp-view and body/air, body/mist.
// COUNTS a lamp and picture: 2048 looks of 4 reads.
struct View { size: vec2f, focal: f32, omega: f32, balls: u32, sources: u32, near: f32, pad: f32, sea: vec4f }   // as in item-light.wgsl: what the air asks
@group(0) @binding(12) var<uniform> view: View;
@group(0) @binding(13) var<uniform> sun_view: SunView;
@group(0) @binding(14) var sun_depth: texture_depth_2d_array;
@group(0) @binding(16) var sun_near: sampler_comparison;
@group(0) @binding(0) var<storage, read_write> lands_at: array<LampBack>;
@group(0) @binding(17) var lamp_tint: texture_2d_array<f32>;   // roots of the shares sent back; a: is anything there

const LAND_LOOKS = 64u;
const LAND_GIVES = 0.45;       // of what the small picture does not hold, a kind whose shader is not here yet: as in the hollows of surface/more.ts
fn land_rim(v: LampView) -> f32 { return 1.0 / sqrt(1.0 + 0.97 * v.tan_half * v.tan_half); }
// Even ways over a ball; of a lamp that points somewhere, over the round part of its picture.
fn land_way(v: LampView, k: u32) -> vec3f {
  let a = 2.39996323 * f32(k);
  let part = (f32(k) + 0.5) / f32(LAMP_BACKS);
  let z = select(1.0 - 2.0 * part, mix(1.0, land_rim(v), part), v.tan_half > 0.0);
  return vec3f(sqrt(max(1.0 - z * z, 0.0)) * vec2f(cos(a), sin(a)), z);
}
// Where a way ends on the lamp's own axes, m; w: 0 where nothing was drawn.
fn land_end(v: LampView, way: vec3f) -> vec4f {
  let far = way * 100.0;
  let s = lamp_place(v, far);
  if (s.layer < 0) { return vec4f(0.0); }
  let d = textureLoad(sun_depth, vec2i(clamp(s.uv, s.lo, s.hi) * SUN_TEXELS), s.layer, 0);
  if (d <= 0.0) { return vec4f(0.0); }
  return vec4f(far * (s.depth / d), 1.0);
}
fn land_tint(v: LampView, way: vec3f) -> vec3f {
  let s = lamp_place(v, way * 100.0);
  if (s.layer < 0) { return vec3f(LAND_GIVES); }
  let c = textureLoad(lamp_tint, vec2i(clamp(s.uv, s.lo, s.hi) * vec2f(textureDimensions(lamp_tint))), s.layer - 3, 0);
  return select(vec3f(LAND_GIVES), c.rgb * c.rgb, c.a > 0.5);
}
@compute @workgroup_size(32) fn lamp_lands(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x / LAMP_BACKS;
  if (i >= 4u) { return; }
  var o = LampBack(vec3f(0.0), 0.0, vec3f(0.0), 0.0, vec3f(0.0), 0.0);
  if (f32(i) < sun_view.most.w) {
    o.many = f32(LAMP_BACKS);
    let v = sun_view.lamps[i];
    let mid = land_way(v, id.x % LAMP_BACKS);
    let e = normalize(cross(mid, select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), abs(mid.z) > 0.9)));
    let f = cross(mid, e);
    let angle = select(12.5663706, 6.2831853 * (1.0 - land_rim(v)), v.tan_half > 0.0) / f32(LAMP_BACKS);
    var at = vec3f(0.0);
    var turn = vec3f(0.0);
    var tint = vec3f(0.0);
    var wide2 = 0.0;
    var all = 0.0;
    var gives = 0.0;
    for (var k = 0u; k < LAND_LOOKS; k++) {
      // Wider patches slide more smoothly and mix the colours of what meets in a corner; this is as narrow as a slow turn stays even (tests/unit/engine/lamp-back.test.ts).
      let r = 0.8 * sqrt((f32(k) + 0.5) / f32(LAND_LOOKS) * angle / 3.14159265);
      let a = 2.39996323 * f32(k) + 0.6;
      let way = normalize(mid + r * (cos(a) * e + sin(a) * f));
      let q = land_end(v, way);
      // Two more a little beside it: how the place is turned.
      let p1 = land_end(v, way + 0.03 * e);
      let p2 = land_end(v, way + 0.03 * f);
      if (q.w * p1.w * p2.w <= 0.0) { continue; }
      let c = cross(p1.xyz - q.xyz, p2.xyz - q.xyz);
      let n = c * select(1.0, -1.0, dot(c, way) > 0.0) / max(length(c), 1e-12);
      let sent = lamp_aims(i, -(v.x * way.x + v.y * way.y + v.z * way.z));
      let far = length(q.xyz);
      // What is near counts for more: it lights its neighbours more.
      let w = (sent + 1e-6) / far;
      at += w * q.xyz;
      turn += w * n;
      tint += w * land_tint(v, way);
      wide2 += w * angle * far * far / max(-dot(n, way), 0.2) / 3.14159265;
      all += w;
      gives += sent;
    }
    if (all > 0.0) {
      let q = at / all;
      let n = turn / all;
      o.at = v.at + v.x * q.x + v.y * q.y + v.z * q.z;
      o.n = v.x * n.x + v.y * n.y + v.z * n.z;
      // The patch is a disc of its own size: near it its light does not grow without end.
      o.wide2 = wide2 / all;
      o.gives = gives / f32(LAND_LOOKS) * angle / 3.14159265;
      o.tint = tint / all;
    }
  }
  lands_at[id.x] = o;
}
