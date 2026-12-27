// The sky behind a hole, read in the direction in which each bent ray leaves. In the march only while there is a sky to read by direction (kinds/black-hole/layer.ts, SkyReader),
// which brings `far_light(d)`: light a steradian from a direction on the scene's axes. No single stars are in it.
struct Bent { x: vec3f, k: f32, y: vec3f, pad0: f32, z: vec3f, pad1: f32 }   // the disc's axes on the scene's; k: angles from the hole over those of the table's eye (kinds/black-hole/layer.ts, turned)
@group(0) @binding(13) var<uniform> bent_sky: Bent;
// angle from the hole of the table's row, 0 to PATH_HALF - 1, among the paths that pass
fn sky_turn(k: f32, e: f32) -> f32 { return e + (3.14159265 - e) * (exp(PATH_CROWD * k / f32(PATH_HALF - 1u)) - 1.0) / (exp(PATH_CROWD) - 1.0); }
// Where a ray that passes comes from, on the disc's axes. Read between rows is the bend alone, not the whole angle: a ray far from the hole goes straight on to a fraction of a pixel
fn sky_way(p: Path, d: vec3f) -> vec3f {
  let e = path_edge(1.0 / p.r0); let i = u32(p.row); let k = f32(i - PATH_HALF); let bend = mix(path_all[i] + sky_turn(k, e), path_all[i + 1u] + sky_turn(k + 1.0, e), fract(p.row));
  let turn = atan2(dot(d, p.e2), -dot(d, p.e1)) * bent_sky.k; let phi = bend - turn; return p.e1 * cos(phi) + p.e2 * sin(phi);
}
fn sky_seen(p: Path, d: vec3f) -> vec4f { let w = sky_way(p, d); let s = far_light(w.x * bent_sky.x + w.y * bent_sky.y + w.z * bent_sky.z); return vec4f(s.light, select(1.0, 0.0, s.whole)); }
