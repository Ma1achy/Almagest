// source: ground/sky.wgsl, the share that each of the eight soils has of the land a pixel sees, or its colour; none where it sees no land but its own
var<private> landHere: vec2u;
fn ownSoils(w: array<f32, 9>) -> array<vec4f, 2> { return array<vec4f, 2>(vec4f(w[0], w[1], w[2], w[3]), vec4f(w[4], w[5], w[6], w[7])); }
