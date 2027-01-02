// #import ../march/box.wgsl
// #import ../march/coupled.wgsl

// #part skyReader
var<private> cloudFirst: u32;
var<private> cloudLive: u32;

fn cl_config(i: u32) -> vec4f { return sky_store[cloudFirst + i]; }
fn cl_billow_texel(i: u32) -> vec4f {
  return vec4f(unpack2x16float(bitcast<u32>(cl_field(2u * i))), unpack2x16float(bitcast<u32>(cl_field(2u * i + 1u))));
}
fn cl_field(i: u32) -> f32 { return sky_store[i >> 2u][i & 3u]; }
fn cl_page_word(i: u32) -> f32 { return cl_field(i); }
fn cl_vox_word(i: u32) -> f32 { return cl_field(i); }
fn cl_live(i: u32) -> vec4f {
  return volume_store[cloudLive + i] * f32(min(cloudLive, 1u));
}
fn cl_puff(first: u32, i: u32) -> vec4f { return sky_store[first / 4u + i]; }

// #end skyReader

fn cloudRegion(primOff: u32, eyeKm: vec3f, d: vec3f, atKm: f32) -> CloudRegion {
  var region: CloudRegion;
  region.endKm = 1e30;
  let count = u32(prim_data[primOff + 4u].w);
  let east = prim_data[primOff + 2u].xyz;
  let up = prim_data[primOff + 4u].xyz;
  let axes = mat3x3f(east, cross(up, east), up);
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  if (cloudFirst != blocks.z) { giverForget(); }
  cloudFirst = blocks.z;
  cloudLive = blocks.w;
  let originM = up * (airWord(blocks.x * 4u + AIR_H_RADIUS_KM) * 1e3);
  let eyeM = originM + axes * (eyeKm * 1e3);
  let ray = axes * d;
  var edgeM = 1e30;
  var taken = 0u;
  for (var i = 0u; i < count; i++) {
    let row = i * CLOUD_CELL_ROWS;
    let joined = cl_config(row + CLOUD_CELL_JOINED);
    // source: OURS, one sky passes into the next by the share of the rays that read it, so that their mean is the mix of both
    if (joined.y > 0.0 && (joined.y == 1.0) != (airLot < airCloudsTurned)) { continue; }
    let least = cl_config(row + CLOUD_CELL_LEAST);
    let cell = cl_config(row + CLOUD_CELL_SIZE);
    let sizeM = cell.xyz;
    let span = volumeBoxSpan(least.xyz - eyeM, sizeM, ray) * 1e-3;
    if (span.y <= atKm || span.y <= span.x) { continue; }
    if (span.x > atKm) {
      region.endKm = min(region.endKm, span.x);
    } else if (sizeM.x < edgeM) {
      edgeM = sizeM.x;
      taken = i;
      region.endKm = min(region.endKm, span.y);
      region.present = true;
      region.fromLeastKm = (eyeM - least.xyz) * 1e-3;
      region.sizeKm = sizeM * 1e-3;
      region.ray = ray;
      region.stepKm = cell.w * 1e-3;
      region.cfg = bitcast<u32>(least.w);
      let faces = vec3u(u32(joined.x));
      region.joinedLow = vec3f((faces >> vec3u(0u, 1u, 2u)) & vec3u(1u));
      region.joinedHigh = vec3f((faces >> vec3u(3u, 4u, 5u)) & vec3u(1u));
    }
  }
  if (region.present) {
    let cfg = region.cfg;
    region.axes = mat3x3f(cl_off_body(cfg, axes[0]), cl_off_body(cfg, axes[1]), cl_off_body(cfg, axes[2]));
    region.offsetKm = cl_off_body(cfg, originM - cl_v4(cfg, 6u).xyz * 1e3) * 1e-3;
    let apart = cl_live(u32(cl_live(0u).z) + taken);
    region.offsetKm = mix(region.offsetKm, apart.xyz, f32(apart.w * cl_live(0u).z > 0.0));
    airMoves = airMoves || cl_live(0u).x > 0.0 || apart.w * cl_live(0u).z > 0.0;
  }
  return region;
}
