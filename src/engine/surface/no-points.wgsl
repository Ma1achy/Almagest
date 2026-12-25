// No thing in the picture is so far that it is a point of light.
struct OfPoints { light: vec3f, before: f32, hides: f32, over: f32, km: f32 }
fn thing_shown(what: u32) -> f32 { return 1.0; }
fn points_on(here: vec2i, white: f32) -> OfPoints { return OfPoints(vec3f(0.0), 0.0, 0.0, 0.0, 0.0); }
