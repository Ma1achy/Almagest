// source: OURS, what the pass of find.wgsl met of the water in a pixel, two rows a pixel: the way to it and its tilt against the mean sea, roughness, height, foam and where its waves were read; halves of numbers that are never infinite
struct WaterFound { surfaceM: f32, normal: vec3f, spread: f32, heightM: f32, atM: vec2f, life: f32, fresh: f32, plume: f32, lace: vec2f, resolved: bool, coast: f32, film: bool }

// source: OURS, a ray that has to wait for a later pass keeps its place in the same two rows, marked by a number that no water has; until it is done it reads as still water there
const WATER_WAITS = 3.0;
fn water_waiting(second: vec4f) -> bool { return unpack2x16float(bitcast<u32>(second.w)).y > 2.5; }

fn water_side(up: vec3f) -> vec3f {
  let guide = vec3f(f32(abs(up.y) >= 0.9), f32(abs(up.y) < 0.9), 0.0);
  return normalize(cross(up, guide));
}

fn water_found_first(w: WaterFound, up: vec3f) -> vec4f {
  let side = water_side(up);
  // source: Cigolla and others 2014, a survey of efficient representations for independent unit vectors, the octahedral one: a lip that hangs over faces down
  let n = vec3f(dot(w.normal, side), dot(w.normal, cross(up, side)), dot(w.normal, up));
  let flat2 = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  let turned = (1.0 - abs(flat2.yx)) * select(vec2f(-1.0), vec2f(1.0), flat2 >= vec2f(0.0));
  let tilt = select(flat2, turned, n.z < 0.0);
  return vec4f(w.surfaceM, bitcast<f32>(pack2x16float(tilt)), bitcast<f32>(pack2x16float(vec2f(w.spread, clamp(w.heightM, -1e4, 1e4)))), bitcast<f32>(pack2x16float(w.lace)));
}

fn water_found_second(w: WaterFound) -> vec4f {
  return vec4f(w.atM, bitcast<f32>(pack2x16float(vec2f(w.life, w.fresh))), bitcast<f32>(pack2x16float(vec2f(w.plume, select(f32(w.resolved) + 0.9 * w.coast * f32(w.resolved), 2.0, w.film)))));
}

fn water_found(first: vec4f, second: vec4f, up: vec3f) -> WaterFound {
  let side = water_side(up);
  let tilt = unpack2x16float(bitcast<u32>(first.y));
  let high = 1.0 - abs(tilt.x) - abs(tilt.y);
  let fold = max(-high, 0.0);
  let flat2 = tilt + select(vec2f(fold), vec2f(-fold), tilt >= vec2f(0.0));
  let rough = unpack2x16float(bitcast<u32>(first.z));
  let foam = unpack2x16float(bitcast<u32>(second.z));
  let rest = unpack2x16float(bitcast<u32>(second.w));
  if (water_waiting(second)) { return WaterFound(first.x, up, rough.x, 0.0, vec2f(0.0), 0.0, 0.0, 0.0, vec2f(0.0), false, 0.0, false); }
  return WaterFound(first.x, normalize(up * high + side * flat2.x + cross(up, side) * flat2.y), rough.x, rough.y, second.xy, foam.x, foam.y, rest.x,
    unpack2x16float(bitcast<u32>(first.w)), rest.y > 0.5, clamp((rest.y - 1.0) / 0.9, 0.0, 1.0), rest.y > 1.95);
}
