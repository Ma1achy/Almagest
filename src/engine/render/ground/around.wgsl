// source: ground/sky.wgsl, the share that each of the eight soils has of the land a pixel sees, or its colour; none where it sees no land but its own
var<private> landHere: vec2u;
fn ownSoils(w: array<f32, 9>) -> mat2x4f { return mat2x4f(w[0], w[1], w[2], w[3], w[4], w[5], w[6], w[7]); }
