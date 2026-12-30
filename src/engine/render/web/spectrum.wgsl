fn web_outside(distM: f32, limitM: f32) -> bool {
  return distM <= WEB_NEAREST_M || distM > limitM;
}

fn web_irradiance(source: vec4f, primitiveAt: u32, distM: f32, limitM: f32) -> vec3f {
  let part = max(distM / limitM, 1e-12);
  let place = min(f32(WEB_BAND_STEPS), part * f32(WEB_BAND_STEPS));
  let lower = min(u32(place), WEB_BAND_STEPS - 1u);
  let offset = primitiveAt - bitcast<u32>(source.z) + u32(source.y) + lower;
  let share = mix(web_primitives[offset].xyz, web_primitives[offset + 1u].xyz, place - f32(lower));
  return share * (source.x / part / part);
}
