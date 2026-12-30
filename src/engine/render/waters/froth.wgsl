// source: sea-maker/core render.rs froth.
struct Froth { life: f32, fresh: f32, plume: f32, drawn: f32 }
fn froth_light(fr: Froth, lump: f32, facing: f32, star_up: f32, sun: vec3f, sky: vec3f) -> vec3f {
  let mu = max(facing, 0.0) * 0.7 + 0.3 * max(star_up, 0.0); let al = (0.32 + 0.26 * fr.fresh + 0.10 * fr.life) * (1.0 + 0.55 * lump);
  return (sun * mu * max(1.0 + 0.8 * lump, 0.15) + sky * (1.0 + 0.40 * lump)) * clamp(al, 0.08, 0.85) / 3.14159265;
}
