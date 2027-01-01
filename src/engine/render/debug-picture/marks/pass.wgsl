// #import ../pass.wgsl

struct Overlay {
  strength: f32, width: u32, height: u32, hasHits: u32,
}

@group(1) @binding(0) var<uniform> overlay: Overlay;
@group(1) @binding(1) var<storage, read> hits: array<vec4f>;

override surfaceHitRows: u32;

fn behindSurface(at: vec4f) -> bool {
  if (overlay.hasHits == 0u) { return false; }
  let pixel = vec2u(at.xy);
  let hit = surfaceHitRows * (pixel.y * overlay.width + pixel.x);
  let distanceM = hits[hit].x;
  // source: pass.wgsl clip, reversed depth is nearM divided by axial distance.
  let slopes = (at.xy - 0.5 * vec2f(f32(overlay.width), f32(overlay.height))) / views[0].focalPx;
  let axialM = distanceM * inverseSqrt(1.0 + dot(slopes, slopes));
  return distanceM > 0.0 && all(hits[hit + surfaceHitRows - 1u].xyz <= vec3f(0.0)) && at.z < nearM / axialM;
}

fn inkAt(colour: u32, at: vec4f) -> vec4f {
  if (behindSurface(at)) { discard; }
  let rgba = unpack4x8unorm(colour);
  return vec4f(rgba.rgb, rgba.a * overlay.strength);
}

@fragment fn overlaySolid(s: Solid) -> @location(0) vec4f {
  if (!shown_at(s.passing, s.pos)) { discard; }
  return inkAt(s.colour, s.pos);
}

@fragment fn overlayMark(s: Sign) -> @location(0) vec4f {
  if (outsideSign(s.shape, s.uv) || !shown_at(s.passing, s.pos)) { discard; }
  return inkAt(s.colour, s.pos);
}

@fragment fn overlayLetter(g: Glyph) -> @location(0) vec4f {
  if (emptyDot(g.bits, g.dotAt) || !shown_at(g.passing, g.pos)) { discard; }
  return inkAt(g.colour, g.pos);
}
