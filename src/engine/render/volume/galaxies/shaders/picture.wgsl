// #import ./peak.wgsl

var<private> gal_opened: u32;

fn galaxyBegin() {
  gal_opened = 0u;
  gal_noise_reads = 0u;
  let first = compose_cfg.round == 0u;
  gal_share = select(0.5, 1.0, first);
  gal_read_share = select(GAL_READ_SHARE, GAL_FIRST_READ_SHARE, first);
  neb_none();
}

// source: OURS, the mean distance of the dust a ray has met, as the logarithm in 256ths, for a tile of the kept sky
const GAL_READ_DUST: u32 = 5u;
fn galaxyReading(reading: u32) -> u32 {
  var most = 0u;
  var dust = vec2f(0.0);
  for (var i = 0u; i < gal_opened; i++) {
    let ray = gal_rays[i];
    if (reading == 2u) { most += ray.long + ray.short; }
    if (reading == 3u) { most += ray.empty; }
    if (reading == 4u) { most = max(most, ray.level); }
    dust += vec2f(ray.depth, ray.dusty);
  }
  let at = round(256.0 * (log2(max(dust.y, 1e-37) / max(dust.x, 1e-37)) + 128.0));
  return most + u32(clamp(at, 1.0, 65535.0)) * u32(dust.x > 0.0 && reading == GAL_READ_DUST);
}

// source: MEASURED against steps an eighth as long in empty gas and a tenth in lit gas that read the gas as wide as a pixel, good to 6 % a pixel, 42 fronts from inside a galaxy, 16 rounds: gas read half a step wide is calm but takes 12 % from the brightest tenth of the light and adds 24 % to the faintest; a tenth of a step wide, 5 and 10 %, and one round scatters 2.5 times as much. Wide in the first round and narrow after it errs least from the second round on.
const NEB_GAS_FIRST: f32 = 0.5;
const NEB_GAS_LATER: f32 = 0.1;
fn galaxySpan(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let unitM = prim_data[primOff + 1u].x;
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  let place = galHead(blocks.x, GALAXY_HEAD_PLACE);
  let half = vec3f(place.x, place.x, place.y);
  let hit = pic_box_hit(frameRay, -half - eyeF, half - eyeF);
  let stop = min(hit.y, opaqueM / unitM);
  if (!(stop > hit.x)) { return vec2f(1.0, 0.0); }
  let way = prim_data[primOff + 2u].w;
  var start = seed;
  // source: galaxy.ts giveMarch, a ray whose number lies under the share that has come takes the finer map, any other the coarser, and its number is spread anew over its side
  if (way < -1.5) {
    let finer = way > -3.5;
    let shown = select(5.0 + way, -2.0 - way, finer);
    if (select(finer, !finer, seed < shown)) { return vec2f(1.0, 0.0); }
    start = select((seed - shown) / (1.0 - shown), seed / shown, finer);
  }
  galOpen(slot, blocks.x, blocks.y, blocks.z, eyeF, frameRay, hit.x, stop, pic_ray_px / compose_cfg.focalPx, start);
  gal_rays[slot].dark = max(way, 0.0);
  neb_gas_share = select(NEB_GAS_LATER, NEB_GAS_FIRST, pic_turn == 0u);
  gal_rays[slot].nebulae = select(0u, blocks.w + DARK_CLOUDS_ROWS, blocks.w > 0u);
  gal_rays[slot].darkClouds = blocks.w;
  gal_rays[slot].near = bitcast<u32>(prim_data[primOff + 4u].w);
  gal_opened = slot + 1u;
  return vec2f(hit.x, stop) * unitM;
}

fn galaxyScale(primOff: u32) -> vec3f {
  let whole = prim_data[primOff + 2u].xyz;
  let resolved = prim_data[primOff + 4u].xyz;
  let escape = volume_store[bitcast<vec4u>(prim_data[primOff + 3u]).y + GALAXY_COLOUR_ESCAPE].xyz;
  return max(vec3f(0.0), whole / escape - resolved);
}

fn galaxyPeak(slot: u32, primOff: u32) -> vec3f {
  return galPeak(slot, galaxyScale(primOff));
}

fn galaxyGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  var part = galGo(slot, select(toM / prim_data[primOff + 1u].x, 1e30, last), last);
  part.light = part.light * galaxyScale(primOff) + gal_rays[slot].own;
  gal_rays[slot].own = vec3f(0.0);
  // source: OURS, a galaxy that passes in is the mean of the picture with it and the one without
  let way = prim_data[primOff + 2u].w;
  part.transmission = mix(vec3f(1.0), part.transmission, select(clamp(1.0 + way, 0.0, 1.0), 1.0, way < -1.5));
  return part;
}
