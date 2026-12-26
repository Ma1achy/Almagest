// What stands under water and is seen from above it. The trace of the spheres notes for each pixel of water (kinds/planet/living/shaders/world.wgsl, `mirrored`): x and y what it mirrors; z the light that comes from
// within it, bed and all, packed; w how far the bed lies behind its surface on this ray (m, a half float), how steeply the ray goes down (8 bits), and what of a thing's light its surface lets up (8 bits).
// Whoever takes this in declares  var water_mirror: texture_2d<u32>;  one texel of zeros where no water is noted.
struct Under { within: u32, bed: f32, fall: f32, lets: f32 }
fn under_at(q: vec2i) -> Under {
  if (any(vec2u(q) >= textureDimensions(water_mirror))) { return Under(0u, 0.0, 0.0, 0.0); }
  let w = textureLoad(water_mirror, q, 0);
  return Under(w.z, unpack2x16float(w.w).x, unpack4x8unorm(w.w).z, unpack4x8unorm(w.w).w);
}
// What the water leaves of the light of a place this far behind its surface, m: down to it and up again, as the trace has it for the bed (water_light). k: a metre of depth.
fn under_leaves(k: vec3f, far: f32, u: Under) -> vec3f { return exp(-min(k * max(far, 0.0) * u.fall, vec3f(60.0))); }
