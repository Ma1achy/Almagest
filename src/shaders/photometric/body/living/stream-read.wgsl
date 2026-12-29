// Where stream.wgsl finds its maps: in the array that holds the sea's waves on other worlds (src/photometric/body/living/stream.ts). 0 and 1 the flow map, 2 the current far around, 3 to 6 the tiles of waves at this moment, 7 the foam's, 8 to 11 the net of sunlight on the bed (stream-net.wgsl), 12 to 14 the foam's finest level.
fn stream_map(layer: u32, uv: vec2f) -> vec4f { return textureSampleLevel(t_waves, s_tile, uv, layer, 0.0); }
fn stream_wide(uv: vec2f) -> vec4f { return textureSampleLevel(t_waves, s_tile, clamp(uv, vec2f(0.001), vec2f(0.999)), 2u, 0.0); }
fn stream_tile(band: u32, uv: vec2f) -> vec3f { return textureSampleLevel(t_waves, s_tile, uv + 0.5 / 512.0, 3u + band, 0.0).xyz; }
// The foam's finest level has twice the points: four of them stand in one texel of the layers 12 to 14, one for each of its three numbers (foam.rs, Lace::read).
fn foam_point(p: vec2u) -> vec3f { let q = (p % 1024u) >> vec2u(1u); let k = (p.y & 1u) * 2u + (p.x & 1u); return vec3f(textureLoad(t_waves, q, 12u, 0)[k], textureLoad(t_waves, q, 13u, 0)[k], textureLoad(t_waves, q, 14u, 0)[k]); }
fn stream_foam(uv: vec2f, wide: f32) -> vec3f {
  let lod = log2(max(wide * 1024.0, 1.0));
  if (lod >= 1.0) { return textureSampleLevel(t_waves, s_tile, uv, 7u, lod - 1.0).xyz; }
  let u = fract(uv) * 1024.0 + 1023.5; let f = floor(u); let e = u - f; let p = vec2u(f);
  let near = mix(mix(foam_point(p), foam_point(p + vec2u(1u, 0u)), e.x), mix(foam_point(p + vec2u(0u, 1u)), foam_point(p + vec2u(1u, 1u)), e.x), e.y);
  return mix(near, textureSampleLevel(t_waves, s_tile, uv, 7u, 0.0).xyz, lod);
}
// The fall of the river itself, which its ripples ride on.
fn stream_tilt() -> vec2f { return vec2f(tab[9].w, tab[10].w); }
// Light from water with this share of air in it, and that share (waters.rs and draw.rs, hide).
fn stream_beaten(air: f32) -> vec4f { let q = clamp(air, 0.0, 1.0) * 15.0; let i = min(u32(q), 14u); return vec4f(mix(tab[8u + i].rgb, tab[9u + i].rgb, q - f32(i)), min(0.96 * air, 0.97)); }
// Sunlight on the bed at a place, by the ripples over it; 1: as under still water (draw.rs, Net::at). Row 7 of `tab` has the low corner of its grid, row 8 its step.
fn net_point(p: vec2u) -> f32 { return textureLoad(t_waves, (p >> vec2u(1u)) % 512u, 8u + (p.y >> 1u) / 512u * 2u + (p.x >> 1u) / 512u, 0)[(p.y & 1u) * 2u + (p.x & 1u)]; }
fn stream_net(x: vec2f) -> f32 {
  if (tab[8].w <= 0.0) { return 1.0; }
  let u = (x - tab[7].zw) / tab[8].w;
  if (!(u.x >= 1.0 && u.y >= 1.0 && u.x < 1298.0 && u.y < 1298.0)) { return 1.0; }
  let q = floor(u); let e = u - q; let p = vec2u(q);
  let c = mix(mix(net_point(p), net_point(p + vec2u(1u, 0u)), e.x), mix(net_point(p + vec2u(0u, 1u)), net_point(p + vec2u(1u, 1u)), e.x), e.y);
  return mix(1.0, c, smoothstep(0.0, 156.0, min(min(u.x, u.y), 1300.0 - max(u.x, u.y))));
}
