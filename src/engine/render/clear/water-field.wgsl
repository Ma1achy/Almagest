// #import ./optics.wgsl

fn clr_field_layer(depthOff: u32, layers: u32, depthM: f32) -> vec2f {
  var lo: u32 = 0u;
  var hi: u32 = layers - 1u;
  for (var it = 0u; it < 6u; it++) {
    if (hi - lo <= 1u) { break; }
    let mid = (lo + hi) >> 1u;
    if (clr_prim_f32(depthOff, mid) <= depthM) { lo = mid; } else { hi = mid; }
  }
  let z0 = clr_prim_f32(depthOff, lo);
  let z1 = clr_prim_f32(depthOff, lo + 1u);
  return vec2f(f32(lo), clamp((depthM - z0) / max(1e-6, z1 - z0), 0.0, 1.0));
}

// source: 26-layer discrete-ordinates underwater light field; underwater/planet-ocean/src/dive/field.rs.
fn clr_field_cube(pt: vec3f, nrmCam: vec3f) -> vec3f {
  let off = clr_light_field_off();
  let f0 = prim_data[off];
  let layers = bitcast<u32>(f0.x);
  let east = prim_data[off + 1u].xyz;
  let north = prim_data[off + 2u].xyz;
  let up = prim_data[off + 3u].xyz;
  let f6 = prim_data[off + 6u];
  let depthOff = bitcast<u32>(f6.x);
  let cubeOff = bitcast<u32>(f6.w);
  let depthM = max(0.0, f0.w - dot(pt, up));
  let lf = clr_field_layer(depthOff, layers, depthM);
  let k = u32(lf.x);
  let nw = vec3f(dot(nrmCam, east), dot(nrmCam, north), dot(nrmCam, up));
  var acc = vec3f(0.0);
  for (var a = 0u; a < 3u; a++) {
    let q = 2u * a + select(0u, 1u, nw[a] < 0.0);
    let w = nw[a] * nw[a];
    let c0 = prim_data[cubeOff + k * 6u + q].xyz;
    let c1 = prim_data[cubeOff + (k + 1u) * 6u + q].xyz;
    acc += mix(c0, c1, lf.y) * w;
  }
  return acc;
}

fn clr_field_dir(tableOff: u32, depthM: f32, travelCam: vec3f) -> vec3f {
  let off = clr_light_field_off();
  let f0 = prim_data[off];
  let layers = bitcast<u32>(f0.x);
  let ups = bitcast<u32>(f0.y);
  let turns = bitcast<u32>(f0.z);
  let dirCount = ups * turns;
  let east = prim_data[off + 1u].xyz;
  let north = prim_data[off + 2u].xyz;
  let up = prim_data[off + 3u].xyz;
  let depthOff = bitcast<u32>(prim_data[off + 6u].x);
  let lf = clr_field_layer(depthOff, layers, depthM);
  let k = u32(lf.x);
  let dw = vec3f(dot(travelCam, east), dot(travelCam, north), dot(travelCam, up));
  let u = clamp((dw.z + 1.0) * 0.5 * f32(ups) - 0.5, 0.0, f32(ups) - 1.001);
  let azRaw = (atan2(dw.y, dw.x) / (2.0 * CLR_PI) + 1.0) * f32(turns) - 0.5;
  let azWrap = azRaw - floor(azRaw / f32(turns)) * f32(turns);
  let i = u32(floor(u));
  let j = u32(floor(azWrap));
  let p = u - f32(i);
  let q = azWrap - f32(j);
  let j0 = j % turns;
  let j1 = (j + 1u) % turns;

  let b0 = tableOff + k * dirCount;
  let v0 = mix(
    mix(prim_data[b0 + i * turns + j0].xyz, prim_data[b0 + i * turns + j1].xyz, q),
    mix(prim_data[b0 + (i + 1u) * turns + j0].xyz, prim_data[b0 + (i + 1u) * turns + j1].xyz, q),
    p,
  );
  let b1 = tableOff + (k + 1u) * dirCount;
  let v1 = mix(
    mix(prim_data[b1 + i * turns + j0].xyz, prim_data[b1 + i * turns + j1].xyz, q),
    mix(prim_data[b1 + (i + 1u) * turns + j0].xyz, prim_data[b1 + (i + 1u) * turns + j1].xyz, q),
    p,
  );
  return mix(v0, v1, lf.y);
}

fn clr_field_inscatter(pt: vec3f, travelCam: vec3f) -> vec3f {
  let off = clr_light_field_off();
  let up = prim_data[off + 3u].xyz;
  let depthM = max(0.0, prim_data[off].w - dot(pt, up));
  return clr_field_dir(bitcast<u32>(prim_data[off + 6u].y), depthM, travelCam);
}

fn clr_field_radiance(pt: vec3f, travelCam: vec3f) -> vec3f {
  let off = clr_light_field_off();
  let up = prim_data[off + 3u].xyz;
  let depthM = max(0.0, prim_data[off].w - dot(pt, up));
  return clr_field_dir(bitcast<u32>(prim_data[off + 6u].z), depthM, travelCam);
}

fn clr_field_turn(field: u32, cosine: f32) -> vec3f {
  let start = bitcast<u32>(prim_data[field + 2u].w);
  let last = prim_data[field + 5u].w - 1.0;
  let angle = acos(clamp(cosine, -1.0, 1.0)) * (last / CLR_PI);
  let slot = min(floor(angle), last - 1.0);
  let offset = start + u32(slot);
  return mix(prim_data[offset].xyz, prim_data[offset + 1u].xyz, angle - slot);
}

fn clr_field_for(medium: i32) -> bool {
  let field = clr_light_field_off();
  return field != 0u && medium == bitcast<i32>(prim_data[field + 3u].w);
}

fn clr_field_reach(medium: i32) -> f32 {
  if (!clr_field_for(medium)) { return CLR_FAR_M; }
  return prim_data[clr_light_field_off() + 4u].w;
}
