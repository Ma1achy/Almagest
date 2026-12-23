// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl

// Band SED of each of the eight stellar populations (peak[8 + 3 pop ..]):
// the summed band flux of its catalogue packets. The star map and the march
// apply them to the populations' unit-luminosity profiles (stellar-field.wgsl
// spectrum). Each active word has a single writer.
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(3) var<storage, read> base_splats: array<RadiativeSplat3D>;
@group(0) @binding(5) var<storage, read> lod_weights: array<f32>;
@group(0) @binding(6) var<storage, read_write> dust_emit: array<vec4<f32>>;
@group(0) @binding(11) var<storage, read_write> peak: array<u32, 128>;
@group(0) @binding(12) var<storage, read_write> partial_sums: array<vec4f>;

// The catalogue retains the mass/age quadrature, heating samples and
// resolved member anchors. Only its integrated spectra enter host fields.
// IDs above the host ranges belong to satellites and tidal structures.
fn population(sp: RadiativeSplat3D, by_age: bool) -> u32 {
  // A transformed system has no single axis or origin. Deposit its
  // transported sites on the same 3D grid in their world coordinates.
  if (clips[0].spheroid.w > 0.) { return 8u; }
  let c = meta_component(sp.meta_word);
  let a = meta_archetype(sp.meta_word);
  if (population_member(sp.meta_word)) {
    if (c == COMPONENT_BULGE) { return 0u; }
    if (c == COMPONENT_HALO) { return 1u; }
    if (c == COMPONENT_BAR) { return 2u; }
    return select(3u, 5u, c == COMPONENT_CLUMP);
  }
  // Inner and outer spectra retain radial abundance and age differences.
  if (a == VOLUME_CLUSTER && c == COMPONENT_CLUMP) { return 5u; }
  if (a != VOLUME_STELLAR || (sp.seed_id & 0xffffffu) >= 500000u) { return 8u; }
  if (c == COMPONENT_BULGE) { return 0u; }
  if (c == COMPONENT_HALO) { return 1u; }
  if (c == COMPONENT_BAR) { return 2u; }
  if (c == COMPONENT_DISC) {
    let lane = (sp.seed_id & 0xffffffu) % 5u;
    // Star ages given: the unresolved field is the drifting light, slot 7.
    if (by_age && lane == 3u) { return 7u; }
    // and its second lane is the loose young associations
    if (by_age && lane == 1u) { return 5u; }
    return select(3u, 4u, lane == 0u);
  }
  return 8u;
}

// Read the catalogue once per system for all ten sums (eight populations,
// two gas), in 32 slices, then add the slices in a fixed order.
const SLICES: u32 = 32u;
var<workgroup> sums: array<vec3f, 256>;

@compute @workgroup_size(256)
fn spectra(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let sys = group.y;
  let size = (obs.counts_pad.x + SLICES - 1u) / SLICES;
  let end = min((group.x + 1u) * size, obs.counts_pad.x);
  let filter_id = i32(obs.k_ext_flags.w);
  var total: array<vec3f, 10>;
  for (var i = group.x * size + lane; i < end; i += 256u) {
    if (lod_weights[i] <= 0.) { continue; }
    let light = dust_emit[2u*i].xyz;
    if (all(light == vec3f(0))) { continue; }
    let sp = base_splats[i];
    if (sys != min(sp.seed_id >> 24u,u32(clips[0].cfg.z)-1u)) { continue; }
    if (filter_id >= 0 && i32(meta_provenance(sp.meta_word)) != filter_id) { continue; }
    // The gas catalogue partitions compact fronts and escaped photons
    // before band projection. Keep its two sums out of stellar populations.
    if (meta_archetype(sp.meta_word) == ARCHETYPE_HII_NEBULA) {
      // Compact gas and its associated continuum are evaluated on
      // their cluster primitive, never again on the smooth sheet.
      if (splat_scores(sp).w < 2.0) { total[select(9u, 8u, sp.dust_or_neb < 1.0)] += light; }
      continue;
    }
    let by_age = clips[sys].halo_fit.w > 0.0;
    let pop = population(sp, by_age);
    if (pop == 3u || (pop == 5u && !by_age)) {
      // Complementary weights keep a moving association continuous and
      // preserve its entire SED. Inner slots 6/7 pair with outer 3/5.
      let inner = 1. - smoothstep(.33,.73,length(local_position(sys,sp.pos.xyz).xy));
      total[pop] += (1.-inner)*light;
      total[select(6u,7u,pop == 5u)] += inner*light;
    } else if (pop < 8u) {
      total[pop] += light;
    }
  }
  for (var k = 0u; k < 10u; k++) {
    workgroupBarrier();
    sums[lane] = total[k];
    for (var stride = 128u; stride > 0u; stride >>= 1u) {
      workgroupBarrier();
      if (lane < stride) { sums[lane] += sums[lane + stride]; }
    }
    if (lane == 0u) { partial_sums[(sys*SLICES+group.x)*10u+k] = vec4f(sums[0], 0.); }
  }
}

@compute @workgroup_size(10)
fn spectra_merge(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) k: u32) {
  let sys = group.y;
  var flux = vec3f(0);
  for (var i = 0u; i < SLICES; i++) { flux += partial_sums[(sys*SLICES+i)*10u+k].xyz; }
  let offset = 32u*sys + select(8u+3u*k, 3u*(k-8u), k >= 8u);
  for (var c = 0u; c < 3u; c++) { peak[offset+c] = bitcast<u32>(flux[c]); }
}
