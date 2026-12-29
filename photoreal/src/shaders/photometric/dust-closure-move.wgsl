// A galaxy page moved over to a new eye, one layer at a time (tile-move.wgsl).
// #import ./dust-closure.wgsl
// #import ./tile-move.wgsl
struct ClosureMove {
  was: ClosurePage, now: ClosurePage,
  shift: vec4f,       // the new page's origin from the old one's; w the layer among the page's
  fresh: vec4f,       // xy where the marched texels begin in their store
}
@group(0) @binding(0) var<uniform> cm: ClosureMove;
@group(0) @binding(1) var<storage, read> cm_tiles: array<MvTile>;
@group(0) @binding(2) var<storage, read_write> mv_stat: array<MvStat>;
@group(0) @binding(3) var cm_s: sampler;
@group(0) @binding(4) var cm_light: texture_2d<f32>;
@group(0) @binding(5) var cm_word: texture_2d<u32>;
@group(0) @binding(6) var cm_fresh_light: texture_2d<f32>;
@group(0) @binding(7) var cm_fresh_word: texture_2d<u32>;
@group(0) @binding(8) var cm_out_light: texture_storage_2d<rgba16float, write>;
@group(0) @binding(10) var<storage, read> cm_was: array<array<u32, 8>>; // MvStat of the old copy's tiles, row by row
@group(0) @binding(9) var cm_out_word: texture_storage_2d<r32uint, write>;

// Everything is relative to the old page's origin.
fn mv_ray(q: vec2f) -> MvRay {
  let r = cl_ray(cm.now.cam, q); let o = r.o + cm.shift.xyz; let k = u32(cm.shift.w);
  pg = cm.was;
  return MvRay(o, r.d, cl_cut(o, r.d, k), cl_cut(o, r.d, k + 1u));
}
fn mv_at(p: vec3f) -> vec2f { pg = cm.was; return cl_project(p); }
fn mv_word(q: vec2i) -> u32 { return textureLoad(cm_word, clamp(q, vec2i(0), vec2i(cm.was.size.xy) - 1) + vec2i(cm.was.block.xy), 0).x; }
fn mv_span(q: vec2i) -> vec2u {
  let n = (vec2u(cm.was.size.xy) + MV_TILE - 1u) / MV_TILE; let t = clamp(vec2i(floor(vec2f(q) / f32(MV_TILE))), vec2i(0), vec2i(n) - 1);
  let i = u32(t.y) * n.x + u32(t.x); let far = cm_was[i][5]; let near = 0xffffu - cm_was[i][4];
  return select(vec2u(near, far), vec2u(0xffffffffu), near > far);
}
fn mv_rank(w: u32) -> u32 { return w & 0xffffu; }
fn mv_along(q: vec2i, w: u32, r: MvRay) -> f32 {
  pg = cm.was; let x = cl_unpack(w).x;
  if (x >= CL_NONE) { return MV_NONE; }
  let a = cl_ray(pg.cam, vec2f(q));
  return dot(a.o + a.d * x - r.o, r.d) / dot(r.d, r.d);
}
fn cm_uv(h: vec2f) -> vec2f { return (clamp(h, vec2f(0.0), cm.was.size.xy - 1.0) + cm.was.block.xy + 0.5) / vec2f(textureDimensions(cm_light)); }
fn mv_light(h: vec2f) -> vec4f { return textureSampleLevel(cm_light, cm_s, cm_uv(h), 0.0); }
fn mv_four(h: vec2f, k: u32) -> vec4f {
  let at = cm_uv(floor(h) + 0.5); // between them, so that rounding cannot choose others
  switch k {
    case 0u: { return textureGather(0, cm_light, cm_s, at); }
    case 1u: { return textureGather(1, cm_light, cm_s, at); }
    case 2u: { return textureGather(2, cm_light, cm_s, at); }
    default: { return textureGather(3, cm_light, cm_s, at); }
  }
}
fn mv_inside(h: vec2f) -> bool { return all(h >= vec2f(2.0)) && all(h <= cm.was.size.xy - 3.0); }
fn mv_fresh(q: vec2i) -> MvTexel { let at = q + vec2i(cm.fresh.xy); return MvTexel(textureLoad(cm_fresh_light, at, 0), textureLoad(cm_fresh_word, at, 0).x); }
fn mv_put(q: vec2i, light: vec4f, w: u32, s: f32, moved: bool) -> u32 {
  let at = vec2u(q) + vec2u(cm.now.block.xy); var word = w;
  if (moved && w != 0xffffffffu) { pg = cm.was; let x = cl_unpack(w); pg = cm.now; word = cl_pack(clamp(s, pg.lim.x, pg.lim.y), s + x.y, x.z); }
  textureStore(cm_out_light, at, light); textureStore(cm_out_word, at, vec4u(word, 0u, 0u, 0u));
  return word;
}
// 16 blocks a tile: tiles along x, blocks along y.
@compute @workgroup_size(8, 8)
fn cl_move(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  mv_block(cm_tiles[id.x], vec2u(id.y % 4u, id.y / 4u), li, vec2u(cm.now.size.xy));
}
