// #import ../radiance.wgsl
// #import ../../shaders/tight.wgsl
// source: OURS, between the light of the rays and the mean of the pixel the row of a pixel holds the light before its solid, what comes through that light, and its points, each apart
fn apart_write(pixel: RadiancePixel, through: vec3f, points: vec3f) -> RadiancePixel {
  var row = pixel;
  let share = vec3u(clamp(through, vec3f(0.0), vec3f(1.0)) * 16383.0 + 0.5);
  row.transmission = vec3f(bitcast<f32>(share.x | (share.y << 14u) | SAFE_BIT), bitcast<vec2f>(tight(points, SAFE_REST)));
  row.flags = (pixel.flags & 0xffffu) | (share.z << 16u);
  return row;
}
fn apart_through(row: RadiancePixel) -> vec3f {
  let word = bitcast<u32>(row.transmission.x);
  return vec3f(f32(word & 16383u), f32((word >> 14u) & 16383u), f32((row.flags >> 16u) & 16383u)) / 16383.0;
}
fn apart_points(row: RadiancePixel) -> vec3f { return loose(bitcast<vec2u>(row.transmission.yz)); }

// source: OURS, how many pictures a pixel is the mean of, in 256ths; and one mark for a pixel with no solid near, which is known whole
const PICTURE_UNIT = 256.0;
const NO_SOLID_NEAR = 8191u;
fn shown_write(radiance: vec3f, pictures: f32) -> vec2u {
  return tight(radiance, select(u32(pictures * PICTURE_UNIT + 0.5), NO_SOLID_NEAR, pictures < 0.0));
}
fn shown_read(word: vec2u) -> vec4f {
  let rest = tight_rest(word);
  return vec4f(loose(word), select(f32(rest) / PICTURE_UNIT, -1.0, rest == NO_SOLID_NEAR));
}
