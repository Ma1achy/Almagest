// The sky through bent space in the body trace: what engine/light/lens/view/project.wgsl made, behind all balls (src/engine/light/lens/view/index.ts). And for an eye that moves fast, the ray of each pixel among the balls, which stand still among
// the stars: what an eye sees is settled by where it is at that moment, so it is the picture of an eye at rest there, turned by the boost and slid by its g (moving-observer study).
struct BentLook { on: f32, hide: u32, moves: f32, kelvin: f32, um: vec4f, eye: Observer }   // hide: balls that the layer draws, a bit each; kelvin: of the light that falls on the balls; um: of the bands
@group(0) @binding(28) var<uniform> bent: BentLook;
// The slot of the hole's own layer, which is never drawn in such a scene: sampled textures are few (parts.ts, withParts). Here it holds light, whole numbers of 32 bits.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
var<private> bent_g: f32;
fn bent_glow(gc: f32) -> vec3f { let x = 14387.77 / (bent.um.xyz * bent.kelvin); return (exp(min(x, vec3f(80.0))) - 1.0) / (exp(min(x / gc, vec3f(80.0))) - 1.0); }   // black body light at gc T over that at T
