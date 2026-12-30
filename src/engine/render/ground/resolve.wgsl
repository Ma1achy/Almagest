@group(0) @binding(11) var groundShape: texture_2d<u32>;
@group(0) @binding(12) var groundIdentity: texture_2d<u32>;
@group(0) @binding(13) var groundSkySeen: texture_2d<u32>;
var<private> shapeAtPixel: vec4f;
var<private> identityAtPixel: vec4u;
