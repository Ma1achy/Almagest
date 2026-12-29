// Clouds grown in voxels, at a point: `Vox::read` and `Vox::ext` of core/src/grow.rs, step by step. Follows field.wgsl, whose noise it uses. Lengths in km. Two blocks: heaps near the eye, the towers of storms round them.
// A block stands on the round planet: its columns are equal ways along the ground from its middle. The lobes finer than a voxel drift with the wind; where the eye's foot stands in each of their patterns is worked
// out beforehand (weather/towers.ts), whole repeats left out.
const GROWN = 2u;
struct Grown {
  c: vec4f, e: vec4f, n: vec4f,      // axes of the block in this frame, up at its middle first; w: the frame's origin along each
  k: vec4f,                          // half its width; a voxel; cells a side; levels, 0: there is no such block
  lobe: array<vec4f, 7>,             // place of the frame's origin in each size of lobe, in cells of it; w: cells a km
  brick: vec4f,                      // its first brick east, north and up, in bricks of 16 cells from its middle; beyond w km from the eye the finest ones give way to coarser
}
struct Towers { block: array<Grown, GROWN>, eye: vec4f }
@group(0) @binding(17) var<uniform> towers: Towers;
@group(0) @binding(18) var t_bricks: texture_3d<f32>;        // bricks of 16 cells and one of the neighbours' round them: depth in the cloud, km, below 0 the way that is clear; how dry it is
@group(0) @binding(19) var t_where: texture_3d<u32>;         // for each finest brick of a block which one holds it (weather/cloud-bricks.ts `table`)
@group(0) @binding(20) var t_grown_foot: texture_2d_array<f32>;   // height of the foot under each column
@group(0) @binding(29) var s_bricks: sampler;
struct Inside { deep: f32, dry: f32, foot: f32, room: f32, there: f32 }   // room: so far from cloud a cell may yet have some; there: 1 in the block, else 0
struct Stands { much: f32, way: f32, there: f32 }            // extinction, 1/km; way that is surely clear
fn brick_tap(at: vec3f) -> vec2f { return textureSampleLevel(t_bricks, s_bricks, at / vec3f(textureDimensions(t_bricks)), 0.0).xy; }
fn brick_where(at: vec3i) -> vec2u { return textureLoad(t_where, at, 0).xy; }
// A place in cells of the finest size, in the brick that `word` names.
fn brick_read(word: u32, cell_: vec3f) -> vec2f { let c = cell_ / f32(1u << ((word >> 12u) & 7u)); let slot = word & 0xfffu; return brick_tap(18.0 * vec3f(vec3u(slot & 15u, (slot >> 4u) & 15u, slot >> 8u)) + 1.0 + c - 16.0 * floor(c / 16.0)); }
fn grown_foot(b: u32, i: vec2i) -> f32 { return textureLoad(t_grown_foot, i, i32(b), 0).x; }
// East and north of a block's middle along the ground.
fn grown_plan(b: u32, spot_: vec3f) -> vec3f {
  let G = towers.block[b]; let q = vec3f(dot(G.e.xyz, spot_) + G.e.w, dot(G.n.xyz, spot_) + G.n.w, dot(G.c.xyz, spot_) + G.c.w); let l = length(q.xy);
  return vec3f(q.xy * select(atan2(l, q.z) / max(l, 1e-9), 1.0 / length(q), l < 1e-5) * sky.r, q.z);
}
fn grown_read(b: u32, spot_: vec3f, high: f32) -> Inside {
  let k = towers.block[b].k; let own = towers.block[b].brick; let g = grown_plan(b, spot_); if (g.z <= 0.0) { return Inside(0.0, 0.0, 0.0, 0.0, 0.0); }
  let u = vec3f((g.xy + k.x) / k.y - 0.5, high / k.y); if (any(u < vec3f(0.0)) || any(u >= vec3f(k.z - 1.001, k.z - 1.001, k.w - 1.001))) { return Inside(0.0, 0.0, 0.0, 0.0, 0.0); }
  let c = vec3f(g.xy / k.y, high / k.y + 0.5); let brick = floor(c / 16.0); let word = brick_where(vec3i(brick - own.xyz) + vec3i(0, 0, i32(16u * b))); let foot = grown_foot(b, vec2i(floor(u.xy)));
  if ((word.x & 0x8000u) == 0u) {
    // Nothing in this brick: the next cloud is farther than was found when it was poured, and than the edge of the bricks that are as empty.
    let f = c - 16.0 * brick; let edge = min(min(min(f.x, 16.0 - f.x), min(f.y, 16.0 - f.y)), min(f.z, 16.0 - f.z)); let room = 0.75 * k.y + 0.05; let least = f32((word.x >> 16u) & 255u) / 255.0 * 0.7; let bricks = f32(min(word.x >> 24u, 5u));
    return Inside(-max(least, room + k.y * (16.0 * max(bricks - 1.0, 0.0) + edge)), 0.0, foot, room, 1.0);
  }
  // Two sizes pass into each other by the way from the eye, so that none is seen to come or go.
  let size = f32(1u << ((word.x >> 12u) & 7u)); let reach = size * own.w; var w = 1.0 - sm(0.75 * reach, reach, length(spot_ - towers.eye.xyz)); if (word.x == word.y) { w = 1.0; }
  var got = vec2f(0.0); if (w > 0.0) { got += w * brick_read(word.x, c); } if (w < 1.0) { got += (1.0 - w) * brick_read(word.y, c); }
  return Inside(got.x, got.y, foot, 0.75 * k.y * size * select(1.0, 2.0, w < 1.0) + 0.05, 1.0);
}
fn grown_ext(b: u32, spot_: vec3f, seen_: f32) -> Stands {
  let high = height_of(spot_); let got = grown_read(b, spot_, high); if (got.there < 0.5) { return Stands(0.0, 0.0, 0.0); }
  let cell = towers.block[b].k.y; if (got.deep < -got.room) { return Stands(0.0, -got.deep - got.room, 1.0); }
  let over = high - got.foot; let calm = sm(0.0, 0.25, over); let ice = sm(8.0, 11.0, high); let dry = max(got.dry, 0.55 * ice); let on = on_body(spot_); var l = 3.4 * cell; var t = 0.0; var lost = 0.0; var fray = 0.0;
  for (var o = 0u; o < 7u; o++) {
    let k = clamp((l / seen_ - 2.0) / 2.4, 0.0, 1.0); let a = 0.36 * l;
    if (k > 0.0) { let L = towers.block[b].lobe[o]; let w = billow(L.xyz + vec3f(0.8 * on.x + 0.6 * on.y, 0.8 * on.y - 0.6 * on.x, on.z) * L.w); t += k * a * (w.x - 0.02) * 3.0; fray += k * a * w[1u + o % 3u]; } else { lost += a * a; }
    l /= 2.05; if (l < 0.006) { break; }
  }
  let g = got.deep + t * (0.60 + 0.40 * calm) * (1.0 - 0.5 * dry) + 2.6 * dry * fray - 1.5 * dry * dry * max(cell, 0.05); let soft = min(0.008 + 0.35 * seen_ + 0.5 * sqrt(lost) + 0.4 * dry * max(cell, 0.05), 0.6);
  var e = sm(-0.7 * soft, soft, g) * sm(-0.01, 0.05, over + 0.06 * clamp(t / max(cell, 0.02), -1.0, 1.0)); if (e <= 0.0) { return Stands(0.0, 0.0, 1.0); }
  // water by height as in rising air, less what dry air from the side has taken
  e *= 1.0 - sm(0.42, 0.72, dry) * (1.0 - ice); let w = 22.0 + 112.0 * pow(max(sm(0.0, 1.5, over), 1e-30), 0.55); let heart = 0.70 + 0.30 * sm(0.0, 0.25, g); return Stands(min(e * (w * heart * (1.0 - 0.96 * sm(0.0, 0.85, dry) * (1.0 - ice))), 140.0), 0.0, 1.0);
}
// The first block that holds the point speaks for it, finest first (`Sky::cloud`).
fn grown_at(spot_: vec3f, seen_: f32) -> f32 { for (var b = 0u; b < GROWN; b++) { if (towers.block[b].k.w < 1.0) { continue; } let s = grown_ext(b, spot_, seen_); if (s.there > 0.5) { return s.much; } } return 0.0; }
// Way to the nearest grown cloud at least; 0: near one or in it (`Sky::way`).
fn grown_way(spot_: vec3f) -> f32 {
  var o = 1e9; let high = height_of(spot_);
  for (var b = 0u; b < GROWN; b++) {
    let k = towers.block[b].k; if (k.w < 1.0) { continue; } let got = grown_read(b, spot_, high); if (got.there > 0.5) { o = min(o, max(-got.deep - got.room, 0.0)); continue; }
    let g = grown_plan(b, spot_); if (g.z < 0.9 * (sky.r + high)) { o = min(o, 50.0); continue; } o = min(o, max(max(high - (k.w - 1.0) * k.y, max(abs(g.x), abs(g.y)) - k.x + k.y), 0.02));
  }
  return o;
}
