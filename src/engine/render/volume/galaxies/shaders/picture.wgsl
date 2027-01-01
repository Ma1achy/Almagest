// #import ./march.wgsl

var<private> gal_opened: u32;

fn galaxyBegin() {
  gal_opened = 0u;
  gal_noise_reads = 0u;
  let first = compose_cfg.round == 0u;
  gal_share = select(0.5, 1.0, first);
  gal_read_share = select(GAL_READ_SHARE, GAL_FIRST_READ_SHARE, first);
  neb_none();
}

fn galaxyReading(reading: u32) -> u32 {
  var most = 0u;
  for (var i = 0u; i < gal_opened; i++) {
    let ray = gal_rays[i];
    if (reading == 2u) { most += ray.long + ray.short; }
    if (reading == 3u) { most += ray.empty; }
    if (reading == 4u) { most = max(most, ray.level); }
  }
  return most;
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
  galOpen(slot, blocks.x, blocks.y, blocks.z, eyeF, frameRay, hit.x, stop, pic_ray_px / compose_cfg.focalPx, seed);
  gal_rays[slot].dark = prim_data[primOff + 2u].w;
  neb_gas_share = select(NEB_GAS_LATER, NEB_GAS_FIRST, pic_turn == 0u);
  gal_rays[slot].nebulae = select(0u, blocks.w + DARK_CLOUDS_ROWS, blocks.w > 0u);
  gal_rays[slot].darkClouds = blocks.w;
  gal_rays[slot].near = bitcast<u32>(prim_data[primOff + 4u].w);
  gal_opened = slot + 1u;
  return vec2f(hit.x, stop) * unitM;
}

fn galaxyGo(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  var part = galGo(slot, select(toM / prim_data[primOff + 1u].x, 1e30, last), last);
  let whole = prim_data[primOff + 2u].xyz;
  let resolved = prim_data[primOff + 4u].xyz;
  let escape = volume_store[bitcast<vec4u>(prim_data[primOff + 3u]).y + GALAXY_COLOUR_ESCAPE].xyz;
  part.light = part.light * max(vec3f(0.0), whole / escape - resolved) + gal_rays[slot].own;
  gal_rays[slot].own = vec3f(0.0);
  return part;
}
