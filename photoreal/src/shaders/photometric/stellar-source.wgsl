// #import ./splat-types.wgsl
// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl

// The unresolved stars' source, once per system version (S3-lite):
//  - star_map / star_mip: the disc's in-plane modulation (arms,
//    stellar_disc_surface; the young stars' places) on a face-on map of the galaxy
//    box, with a box-filtered mip chain. The march reads it at its footprint
//    and evaluates the rest of stellar_emissivity (vertical sheets, thick
//    disc, bulge, bar, halo) in closed form at the sample.

@group(0) @binding(0) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(1) var<storage, read> peak: array<u32, 128>;
// The young stars' light per unit area (volume/young-map.ts), SS_MAP a side, by system.
@group(0) @binding(2) var<storage, read> young: array<vec2f>;
@group(0) @binding(3) var out_map: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(4) var t_map: texture_2d_array<f32>;

// Map texels per side at mip 0.
const SS_MAP: u32 = 1024u;

fn ss_half() -> f32 { return clips[stellar_sys].cfg.w; }

@compute @workgroup_size(8, 8)
fn star_map(@builtin(global_invocation_id) gid: vec3u) {
  stellar_sys=gid.z; if (gid.x >= SS_MAP || gid.y >= SS_MAP) { return; }
  let r = ss_half();
  let texel = 2.0 * r / f32(SS_MAP);
  let p = vec2f(-r) + (vec2f(gid.xy) + 0.5) * texel;
  let disc = stellar_disc_surface(p);
  textureStore(out_map, vec2i(gid.xy), i32(gid.z), vec4f(disc.x, young[(gid.z*SS_MAP + gid.y)*SS_MAP + gid.x], disc.y));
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
