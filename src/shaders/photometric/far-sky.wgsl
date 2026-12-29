// The far sky (photometric/volume/far-sky.ts): light and dust kept by direction round the eye, in tiles of a cube's faces.
// A tile is a small closure page (dust-closure.wgsl): four depth segments along every ray, cut at spheres about its own
// eye, marched by cl_build. This file is the one layout and the one reader: directions to tiles, and what a tile holds.
// Whoever reads by direction (the dust planes, a bent ray, a mirror) binds these three and calls fs_read.
//   fs_map: open table of tiles, x = name, y = slot. fs_eye: a tile's eye less this frame's; w: how much the coarser one under it still shows, 0 for a tile that is whole.
const FS_TILE: f32 = 64.0;     // texels across, without the border
const FS_EDGE: f32 = 2.0;      // border on each side: a cubic reads two past
const FS_SLOT: f32 = FS_TILE + 2.0 * FS_EDGE;
const FS_ACROSS: u32 = 16u;    // slots in a row of the store
const FS_MAP: u32 = 1024u;     // entries of the table
const FS_PROBE: u32 = 32u;     // the longest search in it (tileMap in far-sky.ts keeps to it)
const FS_LAYERS: u32 = 4u;     // CL_K
const FS_NONE: u32 = 0xffffffffu;
struct FsLevel { fine: u32, floor: u32 }   // tiles a face's side is cut into, as powers of two: finest in use, and the one always whole

struct FsPlace { face: u32, uv: vec2f }    // uv over the face, 0 to 1
// Face 2 a + s looks along axis a, backwards where s = 1; its x axis is the next axis (faceAxes in far-sky.ts).
fn fs_place(d: vec3f) -> FsPlace {
  let m = abs(d);
  var a = 0u;
  if (m.y > m.x && m.y >= m.z) { a = 1u; } else if (m.z > m.x) { a = 2u; }
  let s = select(1.0, -1.0, d[a] < 0.0);
  let p = vec2f(d[(a + 1u) % 3u], -s * d[(a + 2u) % 3u]) / max(m[a], 1e-30);
  return FsPlace(2u * a + select(0u, 1u, s < 0.0), clamp(0.5 * p + 0.5, vec2f(0.0), vec2f(1.0)));
}
fn fs_hash(k: u32) -> u32 { return ((k * 0x9e3779b1u) >> 16u) % FS_MAP; }

struct FsTile { slot: u32, texels: f32, corner: vec2f, face: u32 } // texels across the whole face; the tile's first texel on it
// The finest tile that holds this place.
fn fs_find(p: FsPlace, level: FsLevel) -> FsTile {
  for (var up = 0u; up <= 12u && up <= level.fine; up++) {
    let l = level.fine - up;
    if (l < level.floor) { break; }
    let n = 1u << l;
    let at = min(vec2u(p.uv * f32(n)), vec2u(n - 1u));
    let name = (l << 27u) | (p.face << 24u) | (at.y << 12u) | at.x;
    var h = fs_hash(name);
    for (var i = 0u; i < FS_PROBE; i++) {
      let e = fs_map[h];
      if (e.x == name) { return FsTile(e.y, FS_TILE * f32(n), FS_TILE * vec2f(at), p.face); }
      if (e.x == FS_NONE) { break; }
      h = (h + 1u) % FS_MAP;
    }
  }
  return FsTile(FS_NONE, 0.0, vec2f(0.0), 0u);
}
fn fs_corner(slot: u32) -> vec2f { return FS_SLOT * vec2f(f32(slot % FS_ACROSS), f32(slot / FS_ACROSS)); }
// Axis of a face, and the ray of a place on it with unit reach along that axis.
fn fs_ray(face: u32, uv: vec2f) -> vec3f {
  let a = face / 2u; let s = select(1.0, -1.0, (face & 1u) == 1u); let p = 2.0 * uv - 1.0;
  var d: vec3f;
  d[a] = s; d[(a + 1u) % 3u] = p.x; d[(a + 2u) % 3u] = -s * p.y;
  return d;
}

// Catmull-Rom from sixteen texels, held to the range of the four nearest: as the pages are read, over loads, so that no
// filtering reaches the next slot. `h`: texels from the slot's corner, integers at centres.
fn fs_cubic(corner: vec2f, h: vec2f, k: u32) -> vec4f {
  let c = clamp(h, vec2f(1.0), vec2f(FS_SLOT - 2.0) - 1e-3);
  let b = floor(c); let f = c - b; let i = vec2i(corner + b);
  let wx = vec4f(f.x * (-0.5 + f.x * (1.0 - 0.5 * f.x)), 1.0 + f.x * f.x * (-2.5 + 1.5 * f.x), f.x * (0.5 + f.x * (2.0 - 1.5 * f.x)), f.x * f.x * (-0.5 + 0.5 * f.x));
  let wy = vec4f(f.y * (-0.5 + f.y * (1.0 - 0.5 * f.y)), 1.0 + f.y * f.y * (-2.5 + 1.5 * f.y), f.y * (0.5 + f.y * (2.0 - 1.5 * f.y)), f.y * f.y * (-0.5 + 0.5 * f.y));
  var sum = vec4f(0.0); var lo = vec4f(1e30); var hi = vec4f(-1e30);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    let v = textureLoad(fs_light, i + vec2i(x - 1, y - 1), k, 0);
    sum += v * wx[x] * wy[y];
    if ((x == 1 || x == 2) && (y == 1 || y == 2)) { lo = min(lo, v); hi = max(hi, v); }
  } }
  return clamp(sum, lo, hi);
}

struct FsRead { light: vec3f, column: f32, at: f32, found: bool } // `at`: distance along d, in lengths of d
// Segment k along the ray from this frame's eye. First the tile the ray points at says how far its content lies; then the
// content's own direction from that tile's eye is read. s0, s1: the segment's ends, in lengths of d.
fn fs_read(d: vec3f, k: u32, s0: f32, s1: f32, level: FsLevel) -> FsRead {
  let first = fs_place(d);
  var tile = fs_find(first, level);
  if (tile.slot == FS_NONE) { return FsRead(vec3f(0.0), 0.0, 0.5 * (s0 + s1), false); }
  var at = first;
  var h = first.uv * tile.texels - tile.corner + FS_EDGE - 0.5;
  let near = clamp(vec2i(round(h)), vec2i(0), vec2i(i32(FS_SLOT) - 1));
  let r = textureLoad(fs_dist, vec2i(fs_corner(tile.slot)) + near, k, 0).x;
  var s = 0.5 * (s0 + s1);
  if (r < 1e29) {
    // That texel's content, from this frame's eye.
    let uv = (vec2f(near) - FS_EDGE + 0.5 + tile.corner) / tile.texels;
    let p = fs_eye[tile.slot].xyz + r * fs_ray(tile.face, uv);
    s = clamp(dot(p, d) / dot(d, d), s0, s1);
    let there = fs_place(d * s - fs_eye[tile.slot].xyz);
    at = there;
    if (there.face == tile.face) { h = there.uv * tile.texels - tile.corner + FS_EDGE - 0.5; }
    // Past this tile's border: the neighbour holds it.
    if (there.face != tile.face || any(h < vec2f(0.5)) || any(h > vec2f(FS_SLOT - 1.5))) {
      let next = fs_find(there, level);
      if (next.slot != FS_NONE) { tile = next; h = there.uv * tile.texels - tile.corner + FS_EDGE - 0.5; }
    }
  }
  var v = fs_cubic(fs_corner(tile.slot), h, k);
  // A tile that has just come passes over from the coarser one it takes the place of.
  let old = fs_eye[tile.slot].w;
  if (old > 0.0 && tile.texels > FS_TILE * f32(1u << level.floor)) {
    let under = fs_find(at, FsLevel(firstTrailingBit(u32(tile.texels / FS_TILE)) - 1u, level.floor));
    if (under.slot != FS_NONE) { v = mix(v, fs_cubic(fs_corner(under.slot), at.uv * under.texels - under.corner + FS_EDGE - 0.5, k), old); }
  }
  return FsRead(v.xyz, max(v.w, 0.0), s, true);
}
