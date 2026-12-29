// #import ../../points/shaders/point-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ../../points/shaders/source-bands.wgsl

// Band SED of each of the eight stellar populations (peak[8 + 3 pop ..]):
// the summed band flux of its catalogue packets. The star map and the march
// apply them to the populations' unit-luminosity profiles (stellar-field.wgsl
// spectrum). Each active word has a single writer.
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(2) var<storage, read> fields: array<FieldSource>;
@group(0) @binding(3) var<storage, read> points: array<Point>;
@group(0) @binding(4) var<storage, read> band_lut: array<vec4f>;
@group(0) @binding(5) var<storage, read> stellar_weights: array<f32>;
@group(0) @binding(6) var<storage, read_write> dust_emit: array<vec4<f32>>;
@group(0) @binding(11) var<storage, read_write> peak: array<u32, 256>;
@group(0) @binding(12) var<storage, read_write> partial_sums: array<vec4f>;

// The catalogue retains the mass/age quadrature, heating samples and
// resolved member anchors. Only its integrated spectra enter host fields.
// IDs above the host ranges belong to satellites and tidal structures.
fn population(sp: FieldSource) -> u32 {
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
  if (a == VOLUME_CLUSTER && c == COMPONENT_CLUMP) { return 5u; }
  if (a != VOLUME_STELLAR || (sp.seed_id & 0xffffffu) >= 500000u) { return 8u; }
  if (c == COMPONENT_BULGE) { return 0u; }
  if (c == COMPONENT_HALO) { return 1u; }
  if (c == COMPONENT_BAR) { return 2u; }
  if (c == COMPONENT_DISC) { return select(3u, 4u, (sp.seed_id & 0xffffffu) % 5u == 0u); }
  return 8u;
}

// The thin disc's stars by age: knots under 10 Myr (5), the skirt they leave
// behind them to 100 Myr (7), 100 Myr-1 Gyr (6) and older (3). The disc's field
// slots (3 of 5) hold the skirt's dispersed stars. The margins take in the
// rounding of the packed age. Same rule as makers/galaxy/scene/young-map.ts youngClass.
fn population_aged(sp: FieldSource) -> u32 {
  let pop = population(sp);
  let age = unpack2x16float(sp.spec01).x;
  if (pop == 5u || (pop == 3u && (sp.seed_id & 0xffffffu) % 5u == 3u && age < 8.002)) { return select(7u, 5u, age < 7.); }
  return select(pop, 6u, pop == 3u && age < 9.002);
}

fn field_light(sp: FieldSource, weight: f32) -> vec3f {
  let galaxy = 4u * min(sp.seed_id >> 24u, 3u) * BAND_LUT_TOTAL_VEC4S;
  let layer = galaxy + u32(obs.screen_cfg.w) * BAND_LUT_TOTAL_VEC4S;
  let scores = vec4f(unpack2x16float(sp.spec01), unpack2x16float(sp.spec23));
  let nebular = max(sp.nebular, 0.);
  var emitted = weight * eval_band_lut(layer, sp.log_amp, scores, nebular, false);
  if (obs.screen_cfg.w == 0. && obs.counts_pad.z == 1u && obs.counts_pad.w == 3u) {
    let flux = eval_band_lut(layer, sp.log_amp, scores, nebular, false);
    emitted = weight * vec3f((flux.x + flux.y + flux.z) * .35);
  }
  let kind = meta_archetype(sp.meta_word);
  if (kind == VOLUME_STELLAR && meta_flags(sp.meta_word) == 0u && obs.low_right.w > 0.) {
    let lines = weight * eval_band_lut(layer, sp.log_amp, scores, nebular, true);
    emitted = mix(emitted, lines, obs.low_right.w);
  }
  if (kind == VOLUME_CLUSTER && nebular > 0. && weight < 1.) {
    emitted += (1. - weight) * eval_band_lut(layer, sp.log_amp, scores, nebular, true);
  }
  return emitted;
}

// Read the catalogue once per system for all ten sums (eight populations,
// two gas), in 32 slices, then add the slices in a fixed order.
const SLICES: u32 = 32u;
var<workgroup> sums: array<vec3f, 256>;

@compute @workgroup_size(256)
fn spectra(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let sys = group.y;
  let field_count = u32(obs.layer_cfg.w);
  let count = field_count + obs.counts_pad.x;
  let size = (count + SLICES - 1u) / SLICES;
  let end = min((group.x + 1u) * size, count);
  let filter_id = i32(obs.k_ext_flags.w);
  var total: array<vec3f, 10>;
  for (var i = group.x * size + lane; i < end; i += 256u) {
    var sp: FieldSource;
    var light: vec3f;
    if (i < field_count) {
      sp = fields[i];
      if (sys != min(sp.seed_id >> 24u, u32(clips[0].cfg.z) - 1u)) { continue; }
      if (stellar_weights[i] > 0. && (filter_id < 0 || i32(meta_provenance(sp.meta_word)) == filter_id)) {
        light = field_light(sp, stellar_weights[i]);
      }
      dust_emit[i] = vec4f(light, 0.);
    } else {
      light = dust_emit[i].xyz;
      if (stellar_weights[i] <= 0. || all(light == vec3f(0))) { continue; }
      let point = points[i - field_count];
      if (sys != min(point.seed_id >> 24u, u32(clips[0].cfg.z) - 1u)) { continue; }
      sp = FieldSource(point.pos.x, point.pos.y, point.pos.z, point.meta_word,
                       point.log_amp, point.spec01, point.spec23, point.seed_id, point.colour);
    }
    if (all(light == vec3f(0))) { continue; }
    // The gas catalogue partitions compact fronts and escaped photons
    // before band projection. Keep its two sums out of stellar populations.
    if (meta_archetype(sp.meta_word) == ARCHETYPE_HII_NEBULA) {
      // Compact gas and its associated continuum are evaluated on
      // their cluster primitive, never again on the smooth sheet.
      if (unpack2x16float(sp.spec23).y < 2.0) { total[select(9u, 8u, sp.nebular < 1.0)] += light; }
      continue;
    }
    if (clips[sys].disc.y > 0.) {
      // The accepted look: its disc has an outer (3) and an inner (6) spectrum, by radius, and so have its star clusters (5, 7).
      // Where its groups are placed (makers/galaxy/generator/index.ts) those go by their age, like anyone's.
      let placed = clips[sys].disc.y >= 8.;
      let pop = select(population(sp), population_aged(sp), placed && population(sp) == 5u);
      if (pop == 3u || (pop == 5u && !placed)) {
        let inner = 1. - smoothstep(.33,.73,length(local_position(sys,vec3f(sp.x, sp.y, sp.z)).xy));
        total[pop] += (1.-inner)*light;
        total[select(7u, 6u, pop == 3u)] += inner*light;
      } else if (pop < 8u) { total[pop] += light; }
      continue;
    }
    let pop = population_aged(sp);
    if (pop < 8u) { total[pop] += light; }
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

// Planetary nebulae share the old stars' places: after the slices, for each galaxy, the band light of those of its bulge, its
// outer and its inner disc (kinds/nebula/pn-gpu.ts pnSmooth, host.ts smoothNebulae).
const NEBULAE: u32 = 4u * SLICES * 10u;
fn nebulae(sys: u32, pop: u32) -> vec3f {
  let at = NEBULAE + 3u * sys;
  if (pop == 0u) { return partial_sums[at].xyz; }
  // Only the accepted look has a spectrum of its own for the inner disc (6 there).
  let parted = clips[sys].disc.y > 0.;
  if (pop == 3u) { return partial_sums[at + 1u].xyz + select(partial_sums[at + 2u].xyz, vec3f(0), parted); }
  if (pop == 6u && parted) { return partial_sums[at + 2u].xyz; }
  return vec3f(0);
}

@compute @workgroup_size(10)
fn spectra_merge(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) k: u32) {
  let sys = group.y;
  var flux = vec3f(0);
  for (var i = 0u; i < SLICES; i++) { flux += partial_sums[(sys*SLICES+i)*10u+k].xyz; }
  flux += nebulae(sys, k);
  let offset = 32u*sys + select(8u+3u*k, 3u*(k-8u), k >= 8u);
  for (var c = 0u; c < 3u; c++) { peak[offset+c] = bitcast<u32>(flux[c]); }
}
