// #import ./resolve.wgsl

struct ScreenBefore { width: u32, pixels: array<u32> }
@group(0) @binding(7) var<storage, read_write> screen_before: ScreenBefore;

// source: OURS, the light of a hit has changed where its pixel changes by more than this share
const HIT_LIGHT_CHANGES = 1.0 / 32.0;
const HIT_STEPS = array<vec2i, 8>(vec2i(1, 0), vec2i(1, 1), vec2i(0, 1), vec2i(-1, 1), vec2i(-1, 0), vec2i(-1, -1), vec2i(0, -1), vec2i(1, -1));
const HIT_REACH_PX = 256;

struct Before { radiance: vec3f, transmission: vec3f, own: vec3f, depthM: f32 }

fn hit_before(idx: u32, px: i32, py: i32, layer: u32, depthM: f32) -> Before {
  let old = next_history[idx];
  let solid = (layer & LAYER_OPAQUE) != 0u;
  let known = (old.flags & FLAG_HISTORY_VALID) != 0u;
  let ended = known && (old.flags & LAYER_OPAQUE) != 0u;
  let unmet = pic_unmet(layer, depthM, old);
  if (solid && ended && (layer & ~old.flags & LAYER_CROSSING) == 0u && abs(old.depthM - depthM) <= LAYER_TOLERANCE * depthM) {
    let air = pic_even_air(old, depthM);
    return Before(air.radiance, air.transmission, vec3f(1.0), depthM);
  }
  var sum = Before(vec3f(0.0), vec3f(0.0), vec3f(0.0), 0.0);
  var weight = 0.0;
  for (var way = 0; way < 8; way++) {
    for (var step = 1; step <= HIT_REACH_PX; step *= 2) {
      let at = vec2i(px, py) + step * HIT_STEPS[way];
      if (at.x < 0 || at.y < 0 || at.x >= i32(resolve_cfg.width) || at.y >= i32(resolve_cfg.height)) { break; }
      let n = u32(at.y) * resolve_cfg.width + u32(at.x);
      var near = next_history[n];
      if ((near.flags & (LAYER_MASK | FLAG_HISTORY_VALID)) != (layer | FLAG_HISTORY_VALID)) { continue; }
      if (depthM < 1e37 && abs(near.depthM - depthM) > LAYER_TOLERANCE * depthM) { continue; }
      if (solid) { near = pic_even_air(near, depthM); }
      let w = 1.0 / f32(step * step);
      sum.radiance += w * near.radiance;
      sum.transmission += w * near.transmission;
      sum.own += w * history_before(near.flags);
      sum.depthM += w * min(near.depthM, 1e37);
      weight += w;
      break;
    }
  }
  if (weight > 0.0) {
    let depth = sum.depthM / weight;
    return Before(sum.radiance / weight, sum.transmission / weight, sum.own / weight, select(depth, FAR_DEPTH_M, depth >= 0.99e37));
  }
  if (depthM < 1e37) {
    var air = unmet;
    if (ended && (layer & LAYER_CROSSING) == 0u) { air = pic_even_air(old, depthM); }
    if (solid && (layer & ~old.flags & LAYER_CROSSING) != 0u) {
      let sea = res_plain_sea(idx, px, py, Over(air.radiance, air.transmission));
      return Before(sea.light, sea.through, vec3f(1.0), depthM);
    }
    if (solid) { return Before(air.radiance, air.transmission, vec3f(1.0), depthM); }
    return Before(air.radiance, air.transmission * surface_grid[5u * idx + 4u].xyz, air.transmission, depthM);
  }
  return Before(old.radiance, old.transmission, vec3f(1.0), FAR_DEPTH_M);
}

@compute @workgroup_size(8, 8, 1)
fn showNewHits(@builtin(global_invocation_id) gid: vec3u) {
  let py = resolve_cfg.rowStart + gid.y;
  if (gid.x >= resolve_cfg.width || gid.y >= resolve_cfg.rowCount || py >= resolve_cfg.height) { return; }
  let idx = py * resolve_cfg.width + gid.x;
  let layer = pic_layer(idx, resolve_cfg.hasSurfaceHits);
  let old = next_history[idx];
  let was = old.flags & LAYER_MASK;
  let solid = (layer & LAYER_OPAQUE) != 0u;
  let hits = (layer & (LAYER_OPAQUE | LAYER_TRANSPARENT)) != 0u;
  let free = !hits && (was & (LAYER_OPAQUE | LAYER_TRANSPARENT)) == 0u;
  let parts = (resolve_cfg.apart & APART) != 0u;
  if (free && !parts) { return; }
  var depthM = select(FAR_DEPTH_M, old.depthM, free);
  if (hits) { depthM = surface_grid[5u * idx].x; }
  let same = free || ((old.flags & FLAG_HISTORY_VALID) != 0u && was == layer && abs(old.depthM - depthM) <= SAME_DEPTH * depthM);

  var before = Before(old.radiance, old.transmission, vec3f(history_before(old.flags)), depthM);
  if (!same) { before = hit_before(idx, i32(gid.x), i32(py), layer, depthM); }
  let shown = full_rad[idx];
  var lit = RadiancePixel(before.radiance, before.depthM, before.transmission, shown.samples, vec2f(0.0), 0u, shown.flags & ~(FLAG_HAS_MOTION | FLAG_FILLED));
  if (!same || (old.flags & FLAG_FILLED) != 0u) { lit.flags |= FLAG_FILLED; }
  let known = select(0u, sparse_rad[idx].points, same && (sparse_rad[idx].flags & FLAG_TRACED) != 0u);
  lit = res_points(lit, idx, known, i32(gid.x), i32(py), layer);
  let points = lit.radiance - before.radiance;
  var through = before.transmission;
  if (hits) {
    let base = 5u * idx;
    through = select(before.own, before.transmission, solid);
    lit.radiance += through * (surface_grid[base + 2u].xyz + surface_grid[base + 3u].xyz);
    if (solid) { lit.transmission = vec3f(0.0); }
    lit.depthM = depthM;
    lit.emitterId = bitcast<u32>(surface_grid[base].w);
    lit.motionPx = surface_grid[base].yz;
    lit.flags |= bitcast<u32>(surface_grid[base + 1u].w) & FLAG_HAS_MOTION;
  }
  if (same) {
    lit.depthM = shown.depthM;
    lit.emitterId = shown.emitterId;
    lit.motionPx = shown.motionPx;
    lit.flags |= shown.flags & FLAG_HAS_MOTION;
  }
  let over = abs(lit.radiance - shown.radiance) - HIT_LIGHT_CHANGES * max(lit.radiance, shown.radiance);
  if ((resolve_cfg.apart & TELLS) != 0u && (!same || max(over.x, max(over.y, over.z)) > 0.0)) { screen_before.pixels[idx] &= 0x00ffffffu; }
  if (parts) {
    lit.radiance = before.radiance;
    lit = apart_write(lit, through, max(points, vec3f(0.0)));
  }
  full_rad[idx] = lit;
}
