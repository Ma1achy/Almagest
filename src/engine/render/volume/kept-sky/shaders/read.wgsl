// #import ./texel.wgsl
const SKY_FACE_ROWS: u32 = 5u;
const SKY_CELL_ROWS: u32 = 2u;
const SKY_NO_SLOT: u32 = 0xffffffffu;
const SKY_SLOT_TEXELS: u32 = 68u;
const SKY_EDGE: f32 = 2.0;
const SKY_TILE: f32 = 64.0;

struct SkySpot { slot: u32, at: vec2f, under: u32, underAt: vec2f }
struct SkyCell { found: bool, across: vec2f, row: u32 }

fn sky_slots_at(grid: u32) -> u32 { return grid + bitcast<vec4u>(volume_store[grid]).z; }

// source: OURS, the quotient of a direction near an anchor on a face less the anchor itself, with the large parts taken out before 32 bits round them
fn sky_cell(grid: u32, pixel: vec2f, shift: vec3f) -> SkyCell {
  let head = bitcast<vec4u>(volume_store[grid]);
  var best = SkyCell(false, vec2f(0.0), 0u);
  var least = 1e30;
  for (var i = 0u; i < head.x; i++) {
    let row = grid + 1u + SKY_FACE_ROWS * i;
    let right = volume_store[row];
    let down = volume_store[row + 1u];
    let off = volume_store[row + 2u];
    let anchor = volume_store[row + 3u];
    let size = bitcast<vec4u>(volume_store[row + 4u]);
    let axis = size.w >> 1u;
    let way = select(1.0, -1.0, (size.w & 1u) == 1u);
    let moved = vec3f(shift[(axis + 1u) % 3u], -way * shift[(axis + 2u) % 3u], way * shift[axis]) * (right.w / off.w);
    let d = (right.xyz * pixel.x + down.xyz * pixel.y) * down.w + off.xyz - moved;
    let ahead = 1.0 + d.z * off.w;
    if (!(ahead > 1e-6)) { continue; }
    let at = anchor.zw + (d.xy - anchor.xy * d.z) / ahead;
    let beyond = max(max(-at.x, at.x - f32(size.x)), max(-at.y, at.y - f32(size.y)));
    if (!(beyond < least)) { continue; }
    least = beyond;
    let held = clamp(at, vec2f(0.0), vec2f(size.xy) - 1e-3);
    let cell = vec2u(held);
    best = SkyCell(beyond < 1.0, at - vec2f(cell), grid + head.y + SKY_CELL_ROWS * (size.z + cell.y * size.x + cell.x));
  }
  return best;
}

fn sky_spot(grid: u32, pixel: vec2f, shift: vec3f) -> SkySpot {
  let cell = sky_cell(grid, pixel, shift);
  if (!cell.found) { return SkySpot(SKY_NO_SLOT, vec2f(0.0), SKY_NO_SLOT, vec2f(0.0)); }
  let own = volume_store[cell.row];
  let under = volume_store[cell.row + 1u];
  return SkySpot(bitcast<u32>(own.x), own.zw + cell.across * own.y, bitcast<u32>(under.x), under.zw + cell.across * under.y);
}

// source: volume.ts, the six coarsest tiles, the finer ones and those that room came for later lie in three places; `w` is how many the second holds
fn sky_tile_at(tiles: vec4u, slot: u32) -> u32 {
  let firsts = vec3u(0u, 6u, 6u + tiles.w);
  let place = u32(slot >= firsts.y) + u32(slot >= firsts.z);
  return tiles[place] + SKY_SLOT_TEXELS * SKY_SLOT_TEXELS * (slot - firsts[place]);
}

fn sky_load(tiles: vec4u, slot: u32, x: u32, y: u32) -> SkyTexel {
  return sky_unpack(bitcast<vec4u>(volume_store[sky_tile_at(tiles, slot) + SKY_SLOT_TEXELS * y + x]));
}

// source: Catmull & Rom (1974), held to the range of the four nearest as 3b0efc10a far-sky.wgsl does
fn sky_weights(f: f32) -> vec4f {
  return vec4f(f * (-0.5 + f * (1.0 - 0.5 * f)), 1.0 + f * f * (-2.5 + 1.5 * f), f * (0.5 + f * (2.0 - 1.5 * f)), f * f * (-0.5 + 0.5 * f));
}

fn sky_smooth(tiles: vec4u, slot: u32, at: vec2f) -> SkyTexel {
  let h = clamp(at - 0.5, vec2f(1.0), vec2f(f32(SKY_SLOT_TEXELS) - 2.0) - 1e-3);
  let b = vec2u(h);
  let f = h - floor(h);
  let wx = sky_weights(f.x);
  let wy = sky_weights(f.y);
  var sum = SkyTexel(vec3f(0.0), vec3f(0.0), 0.0, 0.0);
  var light = array<vec3f, 2>(vec3f(1e37), vec3f(0.0));
  var passes = array<vec3f, 2>(vec3f(1.0), vec3f(0.0));
  for (var y = 0u; y < 4u; y++) {
    for (var x = 0u; x < 4u; x++) {
      let texel = sky_load(tiles, slot, b.x + x - 1u, b.y + y - 1u);
      let w = wx[x] * wy[y];
      sum.light += texel.light * w;
      sum.passes += texel.passes * w;
      if (x == 0u || x == 3u || y == 0u || y == 3u) { continue; }
      let plain = select(1.0 - f.x, f.x, x == 2u) * select(1.0 - f.y, f.y, y == 2u);
      sum.glowNear += texel.glowNear * plain;
      sum.dustNear += texel.dustNear * plain;
      light[0] = min(light[0], texel.light);
      light[1] = max(light[1], texel.light);
      passes[0] = min(passes[0], texel.passes);
      passes[1] = max(passes[1], texel.passes);
    }
  }
  sum.light = clamp(sum.light, light[0], light[1]);
  sum.passes = clamp(sum.passes, passes[0], passes[1]);
  return sum;
}

fn sky_mix(a: SkyTexel, b: SkyTexel, k: f32) -> SkyTexel {
  return SkyTexel(mix(a.light, b.light, k), mix(a.passes, b.passes, k), mix(a.glowNear, b.glowNear, k), mix(a.dustNear, b.dustNear, k));
}

fn sky_at(grid: u32, tiles: vec4u, spot: SkySpot) -> SkyTexel {
  let own = sky_smooth(tiles, spot.slot, spot.at);
  let shown = volume_store[sky_slots_at(grid) + spot.slot].w;
  if (shown >= 1.0 || spot.under == SKY_NO_SLOT) { return own; }
  return sky_mix(sky_smooth(tiles, spot.under, spot.underAt), own, shown);
}

struct SkyRead { light: vec3f, passes: vec3f, glowNear: f32, dustNear: f32, found: bool }

// source: OURS, glow and dust are each looked up where they stand as seen from this eye, each by its own depth, so that neither is drawn at the other's place
fn sky_read(grid: u32, tiles: vec4u, pixel: vec2f, focalPx: f32) -> SkyRead {
  let spot = sky_spot(grid, pixel, vec3f(0.0));
  if (spot.slot == SKY_NO_SLOT) { return SkyRead(vec3f(0.0), vec3f(1.0), 0.0, 0.0, false); }
  let first = sky_at(grid, tiles, spot);
  let eye = volume_store[sky_slots_at(grid) + spot.slot].xyz;
  var seen = SkyRead(first.light, first.passes, first.glowNear, first.dustNear, true);
  if (!any(eye != vec3f(0.0))) { return seen; }
  let long = length(vec3f(pixel, focalPx)) / focalPx;
  let glow = sky_spot(grid, pixel, eye * (long * first.glowNear));
  if (glow.slot != SKY_NO_SLOT) { seen.light = sky_at(grid, tiles, glow).light; }
  let dust = sky_spot(grid, pixel, eye * (long * first.dustNear));
  if (dust.slot != SKY_NO_SLOT) { seen.passes = sky_at(grid, tiles, dust).passes; }
  return seen;
}
