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
@group(0) @binding(11) var<storage, read_write> peak: array<u32>;

// The catalogue retains the mass/age quadrature, heating samples and
// resolved member anchors. Only its integrated spectra enter host fields.
// IDs above the host ranges belong to satellites and tidal structures.
fn population(sp: RadiativeSplat3D) -> u32 {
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
  if (c == COMPONENT_DISC) { return select(3u, 4u, (sp.seed_id & 0xffffffu) % 5u == 0u); }
  return 8u;
}

var<workgroup> sums: array<vec3f, 256>;
@compute @workgroup_size(256)
fn spectra(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  var total = vec3f(0);
  for (var i = lane; i < obs.counts_pad.x; i += 256u) {
    if (lod_weights[i] <= 0.) { continue; }
    let sp = base_splats[i];
    if(group.y != min(sp.seed_id >> 24u,u32(clips[0].cfg.z)-1u)){continue;} let filter_id = i32(obs.k_ext_flags.w);
    if (filter_id >= 0 && i32(meta_provenance(sp.meta_word)) != filter_id) { continue; }
    // The gas catalogue partitions compact fronts and escaped photons
    // before band projection. Keep its two sums out of stellar populations.
    if (meta_archetype(sp.meta_word) == ARCHETYPE_HII_NEBULA) {
      // Compact gas and its associated continuum are evaluated on
      // their cluster primitive, never again on the smooth sheet.
      let detail = splat_scores(sp).w;
      if (detail >= 2.0) { continue; }
      let gas = select(9u, 8u, sp.dust_or_neb < 1.0);
      if (group.x == gas) { total += dust_emit[2u*i].xyz; }
      continue;
    }
    if (group.x >= 8u) { continue; }
    let pop = population(sp);
    if (pop == 3u || pop == 5u) {
      // Complementary weights keep a moving association continuous and
      // preserve its entire SED. Inner slots 6/7 pair with outer 3/5.
      let inner = 1. - smoothstep(.33,.73,length(local_position(group.y,sp.pos.xyz).xy));
      if (group.x == pop) { total += (1.-inner)*dust_emit[2u*i].xyz; }
      if (group.x == select(6u,7u,pop == 5u)) { total += inner*dust_emit[2u*i].xyz; }
    } else if (pop == group.x) {
      total += dust_emit[2u*i].xyz;
    }
  }
  sums[lane] = total;
  for (var stride = 128u; stride > 0u; stride >>= 1u) {
    workgroupBarrier();
    if (lane < stride) { sums[lane] += sums[lane + stride]; }
  }
  if (lane == 0u) {
    let flux = sums[0];
    if (group.x >= 8u) {
      let offset = 3u * (group.x - 8u);
      for (var c = 0u; c < 3u; c++) { peak[32u*group.y+offset+c] = bitcast<u32>(flux[c]); }
      return;
    }
    for (var j = 0u; j < 3u; j++) { peak[32u*group.y+8u+3u*group.x+j] = bitcast<u32>(flux[j]); }
  }
}

// A prewarm-only partition of the full, pre-detection diffuse catalogue.
// Every cluster and gas packet is absent here. They enter the cut once,
// even when the camera sees resolved members instead of the parent.
@compute @workgroup_size(256)
fn incident_spectra(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  var total = vec3f(0);
  for (var i = lane; i < obs.counts_pad.x; i += 256u) {
    let sp = base_splats[i];
    if (meta_archetype(sp.meta_word) != VOLUME_STELLAR ||
        group.y != min(sp.seed_id >> 24u, u32(clips[0].cfg.z)-1u)) { continue; }
    let pop = population(sp);
    let f = dust_emit[2u*i + 1u].xyz;
    if (pop == 3u || pop == 4u || pop == 5u) {
      // stellarLight assigns the dispersed field log ages 8.80..9.45
      // in a disc. Keep that population separate from the old sheet, and
      // share the eye's radial inner/outer split to preserve radial gradients.
      let young = select(1. - smoothstep(8.8, 9.45, splat_scores(sp).x), 1., pop == 5u);
      let inner = 1. - smoothstep(.33, .73, length(local_position(group.y, sp.pos.xyz).xy));
      let old = select(3u,4u,pop == 4u);
      if (group.x == 5u) { total += f * young * (1.-inner); }
      if (group.x == 7u) { total += f * young * inner; }
      if (group.x == old) { total += f * (1.-young) * select(1.-inner,1.,old==4u); }
      if (group.x == 6u && old==3u) { total += f * (1.-young) * inner; }
    } else if (pop == group.x) { total += f; }
  }
  sums[lane] = total;
  for (var stride=128u; stride>0u; stride/=2u) {
    workgroupBarrier();
    if (lane<stride) { sums[lane]+=sums[lane+stride]; }
  }
  if (lane==0u) {
    let a=128u+24u*group.y+3u*group.x;
    for (var c=0u;c<3u;c++) { peak[a+c]=bitcast<u32>(sums[0][c]); }
  }
}
