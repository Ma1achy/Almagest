// Cells of Astrophage round the eye, in the body trace: the picture that star-life/cell/cells.wgsl gathers stands before all else. Two half floats and two more a texel; behind the
// picture one row of numbers: light of red, green and blue in each band, how many texels are filled, km to what is sharp, share.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
fn cells_at(p: vec2i, most: vec2i) -> vec4f { let w = textureLoad(hole_seen, clamp(p, vec2i(0), most), 0).xy; return vec4f(unpack2x16float(w.x), unpack2x16float(w.y)); }
fn cells_row(i: u32) -> vec4f { let y = textureDimensions(hole_seen).y - 1u; return vec4f(bitcast<vec2f>(textureLoad(hole_seen, vec2u(2u * i, y), 0).xy), bitcast<vec2f>(textureLoad(hole_seen, vec2u(2u * i + 1u, y), 0).xy)); }
struct CellsSeen { light: vec3f, cover: f32, far: f32 }
fn cells_seen(id: vec2u) -> CellsSeen {
  if (textureDimensions(hole_seen).x < 8u) { return CellsSeen(vec3f(0.0), 0.0, 0.0); }
  let red = cells_row(0u); let green = cells_row(1u); let blue = cells_row(2u); let more = cells_row(3u);
  if (red.w <= 0.0) { return CellsSeen(vec3f(0.0), 0.0, 0.0); }
  let size = more.xy; let at = (vec2f(id) + 0.5) / view.size * size - 0.5; let low = floor(at); let t = at - low; let p = vec2i(low); let most = vec2i(size) - 1;
  let c = mix(mix(cells_at(p, most), cells_at(p + vec2i(1, 0), most), t.x), mix(cells_at(p + vec2i(0, 1), most), cells_at(p + vec2i(1, 1), most), t.x), t.y);
  let cover = red.w * min(c.a, 1.0);
  return CellsSeen(cover * (red.xyz * c.r + green.xyz * c.g + blue.xyz * c.b), cover, more.z);
}
