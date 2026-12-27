struct BentLook { on: f32, hide: u32, moves: f32, kelvin: f32, um: vec4f, eye: Observer }   // hide: balls that the layer draws, a bit each; kelvin: of the light that falls on the balls; um: of the bands
@group(0) @binding(28) var<uniform> bent: BentLook;
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
var<private> bent_g: f32;
fn bent_glow(gc: f32) -> vec3f { let x = 14387.77 / (bent.um.xyz * bent.kelvin); return (exp(min(x, vec3f(80.0))) - 1.0) / (exp(min(x / gc, vec3f(80.0))) - 1.0); }
