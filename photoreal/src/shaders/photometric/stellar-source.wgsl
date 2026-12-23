// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl

// The unresolved stars' source, once per system version (S3-lite):
//  - star_map / star_mip: the disc's in-plane modulation (arms, patterns,
//    young clusters; stellar_disc_surface) on a face-on map of the galaxy
//    box, with a box-filtered mip chain. The march reads it at its footprint
//    and evaluates the rest of stellar_emissivity (vertical sheets, thick
//    disc, bulge, bar, halo) in closed form at the sample.
//  - star_basis / star_regions: the light groups' sources (16 regions of
//    the galaxy box, merged to 8 by light_groups), from the same field:
//    luminosity, luminosity-weighted centroid and spread per region. Each
//    population's volume integrals are taken once per system version;
//    every frame weights them with the current band SEDs.
// Band SEDs (spectrum(pop), peak[8..31]) come from the spectra pass.

@group(0) @binding(0) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(1) var<storage, read> peak: array<u32, 128>;
@group(0) @binding(2) var<storage, read_write> radiation: array<VolumetricLightSource, 64>;
@group(0) @binding(3) var out_map: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var t_map: texture_2d_array<f32>;
@group(0) @binding(5) var s_map: sampler;
// Per system, region and population: the integrals of (p, p.p) and of 1,
// weighted by the population's unit-luminosity density.
@group(0) @binding(6) var<storage, read_write> basis: array<vec4f>;

// Map texels per side at mip 0 and the regions' integration grid.
const SS_MAP: u32 = 1024u;
const SS_COLS: u32 = 256u;
const SS_ZS: u32 = 64u;

fn ss_half() -> f32 { return clips[stellar_sys].cfg.w; }

@compute @workgroup_size(8, 8)
fn star_map(@builtin(global_invocation_id) gid: vec3u) {
  stellar_sys=gid.z; if (gid.x >= SS_MAP || gid.y >= SS_MAP) { return; }
  let r = ss_half();
  let texel = 2.0 * r / f32(SS_MAP);
  let p = vec2f(-r) + (vec2f(gid.xy) + 0.5) * texel;
  textureStore(out_map, vec2i(gid.xy), i32(gid.z), stellar_disc_surface(p, texel));
}

// One mip from the level above (t_map is that level's view).
@compute @workgroup_size(8, 8)
fn star_mip(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(out_map);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  let s = vec2i(gid.xy) * 2;
  let v = textureLoad(t_map, s,i32(gid.z), 0) + textureLoad(t_map, s + vec2i(1, 0), i32(gid.z),0)
        + textureLoad(t_map, s + vec2i(0, 1), i32(gid.z),0) + textureLoad(t_map, s + vec2i(1, 1), i32(gid.z),0);
  textureStore(out_map, vec2i(gid.xy), i32(gid.z), 0.25 * v);
}

// The map's modulation at p, filtered to the footprint fp.
fn ss_surf(p: vec2f, fp: f32) -> vec4f {
  let r = ss_half();
  let uv = (p / r + 1.0) * 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0); }
  let lod = log2(max(fp * f32(SS_MAP) / (2.0 * r), 1.0));
  return textureSampleLevel(t_map, s_map, uv, i32(stellar_sys),lod);
}

// The integrals use the local galaxy model and the face-on map. The host
// clears validity whenever it rebuilds that map. Compare every other input
// by bits, including the system extent. The spectra are applied later, and
// so is rigid placement.
struct ModelKey {
  valid: u32,
  dirty: u32,
  model: array<u32,32>,
}
@group(0) @binding(7) var<storage,read_write> keys: array<ModelKey,4>;

@compute @workgroup_size(1)
fn check_model(@builtin(global_invocation_id) id: vec3u) {
  let sys = id.x;
  var dirty = keys[sys].valid == 0u;
  let model = array<vec4f,8>(
    clips[sys].cfg, clips[sys].bar, clips[sys].bulge, clips[sys].disc,
    clips[sys].shape, clips[sys].spheroid, clips[sys].halo, clips[sys].halo_fit);
  for (var k = 0u; k < 32u; k++) {
    let word = bitcast<u32>(model[k/4u][k%4u]);
    dirty = dirty || keys[sys].model[k] != word;
    keys[sys].model[k] = word;
  }
  keys[sys].valid = 1u;
  keys[sys].dirty = u32(dirty);
}

var<workgroup> volumes: array<f32, 256>;
var<workgroup> moments: array<vec4f, 256>;
var<workgroup> dirty_model: u32;

// Sixteen regions (4 x 4 in the plane; the central ones narrow, as the
// stellar grid's were), one workgroup each.
@compute @workgroup_size(256)
fn star_basis(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { dirty_model = keys[group.y].dirty; }
  if (workgroupUniformLoad(&dirty_model) == 0u) { return; }
  stellar_sys = group.y;
  let edges = array<u32, 5>(0u, 120u, 128u, 136u, 256u);
  let x = group.x % 4u;
  let y = group.x / 4u;
  let w = edges[x + 1u] - edges[x];
  let area = w * (edges[y + 1u] - edges[y]);
  let r = ss_half();
  let cxy = 2.0 * r / f32(SS_COLS);
  let cz = 2.0 * r / f32(SS_ZS);
  var vol: array<f32, 8>;
  var mom: array<vec4f, 8>;
  for (var i = lane; i < area; i += 256u) {
    let xy = vec2f(-r) + (vec2f(vec2u(edges[x] + i % w, edges[y] + i / w)) + 0.5) * cxy;
    let surf = ss_surf(xy, cxy);
    for (var k = 0u; k < SS_ZS; k++) {
      let p = vec3f(xy, -r + (f32(k) + 0.5) * cz);
      let disc = disc_density(p, cz, surf);
      let part = disc_split(disc.w);
      let split = clips[stellar_sys].halo_fit.w > 0.0;
      let density = array<f32, 8>(
        bulge_density(p, cxy, cz), halo_density(p, cxy), bar_density(p, cz), disc.y * part.x,
        disc.x, select(disc.z * part.x, disc.z, split), disc.y * part.y,
        select(disc.z * part.y, drift_density(p, cz, surf), split));
      let q = vec4f(p, dot(p, p));
      for (var pop = 0u; pop < 8u; pop++) {
        vol[pop] += density[pop];
        mom[pop] += q * density[pop];
      }
    }
  }
  let base = (group.y * 16u + group.x) * 16u;
  let cell = cxy * cxy * cz;
  for (var pop = 0u; pop < 8u; pop++) {
    workgroupBarrier();
    volumes[lane] = vol[pop];
    moments[lane] = mom[pop];
    for (var stride = 128u; stride > 0u; stride >>= 1u) {
      workgroupBarrier();
      if (lane < stride) {
        volumes[lane] += volumes[lane + stride];
        moments[lane] += moments[lane + stride];
      }
    }
    if (lane == 0u) {
      basis[base + 2u * pop] = moments[0] * cell;
      basis[base + 2u * pop + 1u] = vec4f(volumes[0] * cell, 0.0, 0.0, 0.0);
    }
  }
}

// Each region is a point group with a Gaussian spread.
@compute @workgroup_size(16)
fn star_regions(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) region: u32) {
  stellar_sys = group.x;
  let base = (group.x * 16u + region) * 16u;
  var rgb = vec3f(0.0);
  var m = vec4f(0.0);
  // A transformed system's stars are deposited on the grid instead.
  if (clips[group.x].spheroid.w <= 0.0) {
    for (var pop = 0u; pop < 8u; pop++) {
      let light = spectrum(pop);
      rgb += light * basis[base + 2u * pop + 1u].x;
      m += (light.x + light.y + light.z) * basis[base + 2u * pop];
    }
  }
  let r = ss_half();
  let cell = vec3f(2.0 * r / f32(SS_COLS), 2.0 * r / f32(SS_COLS), 2.0 * r / f32(SS_ZS));
  let mean = m / max(dot(rgb, vec3f(1.0)), 1e-30);
  let variance = max(mean.w - dot(mean.xyz, mean.xyz), dot(cell, cell) / 12.0);
  radiation[16u*group.x+region] = VolumetricLightSource(vec4f(mean.xyz, variance), vec4f(rgb / 12.566371, 0.0));
}
