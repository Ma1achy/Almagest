// source: OURS, what the pass of find.wgsl met of the water in a pixel, two rows a pixel: the way to it and its tilt against the mean sea, roughness, height, foam and where its waves were read; halves of numbers that are never infinite
struct WaterFound { surfaceM: f32, normal: vec3f, spread: f32, heightM: f32, atM: vec2f, life: f32, fresh: f32, plume: f32, lace: vec2f, resolved: bool }

fn water_side(up: vec3f) -> vec3f {
  let guide = vec3f(f32(abs(up.y) >= 0.9), f32(abs(up.y) < 0.9), 0.0);
  return normalize(cross(up, guide));
}

fn water_found_first(w: WaterFound, up: vec3f) -> vec4f {
  let side = water_side(up);
  let tilt = vec2f(dot(w.normal, side), dot(w.normal, cross(up, side))) / max(dot(w.normal, up), 0.02);
  return vec4f(w.surfaceM, bitcast<f32>(pack2x16float(tilt)), bitcast<f32>(pack2x16float(vec2f(w.spread, clamp(w.heightM, -1e4, 1e4)))), bitcast<f32>(pack2x16float(w.lace)));
}

fn water_found_second(w: WaterFound) -> vec4f {
  return vec4f(w.atM, bitcast<f32>(pack2x16float(vec2f(w.life, w.fresh))), bitcast<f32>(pack2x16float(vec2f(w.plume, f32(w.resolved)))));
}

fn water_found(first: vec4f, second: vec4f, up: vec3f) -> WaterFound {
  let side = water_side(up);
  let tilt = unpack2x16float(bitcast<u32>(first.y));
  let rough = unpack2x16float(bitcast<u32>(first.z));
  let foam = unpack2x16float(bitcast<u32>(second.z));
  let rest = unpack2x16float(bitcast<u32>(second.w));
  return WaterFound(first.x, normalize(up + side * tilt.x + cross(up, side) * tilt.y), rough.x, rough.y, second.xy, foam.x, foam.y, rest.x,
    unpack2x16float(bitcast<u32>(first.w)), rest.y > 0.5);
}
