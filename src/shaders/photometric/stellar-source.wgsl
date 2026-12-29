// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl
// #import ./disc-structure.wgsl

// The unresolved stars' source, once per system version (S3-lite):
//  - star_map / star_mip: the disc's in-plane modulation (arms,
//    stellar_disc_surface; the young stars' places) on a face-on map of the galaxy
//    box, with a box-filtered mip chain. The march reads it at its footprint
//    and evaluates the rest of stellar_emissivity (vertical sheets, thick
//    disc, bulge, bar, halo) in closed form at the sample.

@group(0) @binding(0) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(1) var<storage, read> peak: array<u32, 256>;
// The young stars' light per unit area (volume/young-map.ts), a map's side squared, by system.
@group(0) @binding(2) var<storage, read> young: array<vec2f>;
@group(0) @binding(3) var out_map: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var t_map: texture_2d_array<f32>;
// Where those stars stand in their layer: that light times height and times height squared, in layer heights (young-map.ts).
@group(0) @binding(5) var<storage, read> young_tall: array<vec4f>;

// Per system: twist, offset (2), kpc per unit, then for each of 256 rows the arms' strength (8) and what keeps the ring's light (z.xy; physics/stellar-disc.ts discLook).
struct DiscLook { at: vec4f, gain: array<array<vec4f, 3>, 256> }
@group(0) @binding(7) var<storage, read> look: array<DiscLook>;

// Half-size of the map: the disc's light ends well inside the starlight's box (star_span).
fn ss_half() -> f32 { return star_span() * clips[stellar_sys].cfg.w; }

// Patches the stars keep from the gas they were born in: spread of ln light over 1 Gyr (x) and of 100 Myr to 1 Gyr (y).
// Twin: physics/stellar-disc.ts discSurface.
const MOTTLE = vec2f(.07, .3);
const MOTTLE_FINE = 3.;
const MOTTLE_OFFSET = vec2f(23.7, 41.3);
fn mottle(p: vec2f, texel: f32) -> vec2f {
  let q = look[stellar_sys].at;
  let r = length(p);
  let s = MOTTLE * smoothstep(.15, .6, r);
  let log = structure_at(MOTTLE_FINE * max(r * q.w, .05), atan2(p.y, p.x), q.x, q.yz + MOTTLE_OFFSET, MOTTLE_FINE * texel * q.w, 0., 0.).x;
  return exp(s * log - .5 * s * s);
}
// The disc's older stars at p: arms of their own strength, patches, and every ring's light kept. The accepted look has its own.
fn ss_disc(p: vec2f, texel: f32) -> vec2f {
  if (accepted_look()) { return stellar_disc_surface(p, texel); }
  let u = min(254.999, length(p) * 64.);
  let i = u32(u);
  let a = look[stellar_sys].gain[i];
  let b = look[stellar_sys].gain[i + 1u];
  for (var k = 0u; k < 8u; k++) { arm_gain[k] = mix(a[k / 4u][k % 4u], b[k / 4u][k % 4u], fract(u)); }
  return stellar_disc_surface(p, texel) * mottle(p, texel) * mix(a[2].xy, b[2].xy, fract(u));
}

@compute @workgroup_size(8, 8)
fn star_map(@builtin(global_invocation_id) gid: vec3u) {
  let SS_MAP = textureDimensions(out_map).x;
  stellar_sys=gid.z; if (gid.x >= SS_MAP || gid.y >= SS_MAP) { return; }
  let r = ss_half();
  let texel = 2.0 * r / f32(SS_MAP);
  let p = vec2f(-r) + (vec2f(gid.xy) + 0.5) * texel;
  // #instead star_map_disc
  let disc = ss_disc(p, texel);
  textureStore(out_map, vec2i(gid.xy), i32(gid.z), vec4f(disc.x, young[(gid.z*SS_MAP + gid.y)*SS_MAP + gid.x], disc.y));
  textureStore(out_map, vec2i(gid.xy), i32(gid.z) + i32(textureNumLayers(out_map)) / 2, young_tall[(gid.z*SS_MAP + gid.y)*SS_MAP + gid.x]);
}

// One mip from the level above (t_map is that level's view).
@compute @workgroup_size(8, 8)
fn star_mip(@builtin(global_invocation_id) gid: vec3u) {
  let dims = textureDimensions(out_map);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  let s = vec2i(gid.xy) * 2;
  let half = i32(textureNumLayers(out_map)) / 2;
  for (var z = i32(gid.z); z < 2 * half; z += half) {
    let v = textureLoad(t_map, s, z, 0) + textureLoad(t_map, s + vec2i(1, 0), z, 0)
          + textureLoad(t_map, s + vec2i(0, 1), z, 0) + textureLoad(t_map, s + vec2i(1, 1), z, 0);
    textureStore(out_map, vec2i(gid.xy), z, 0.25 * v);
  }
}
