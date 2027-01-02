@group(0) @binding(8) var<storage, read> netRows: array<f32>;
fn net_level(atM: vec2f, level: u32) -> f32 {
  var first = 0u;
  for (var i = 0u; i < level; i++) { first += (u32(NET_TEXELS) >> i) * (u32(NET_TEXELS) >> i); }
  let n = i32(NET_TEXELS) >> level;
  let q = atM / NET_M * f32(n) - 0.5;
  let c = vec2i(floor(q));
  let f = q - floor(q);
  let m = n - 1;
  let a = vec2i(c.x & m, c.y & m);
  let b = vec2i((c.x + 1) & m, (c.y + 1) & m);
  return mix(mix(netRows[first + u32(a.y * n + a.x)], netRows[first + u32(a.y * n + b.x)], f.x), mix(netRows[first + u32(b.y * n + a.x)], netRows[first + u32(b.y * n + b.x)], f.x), f.y);
}
fn shore_net(atM: vec2f, lod: f32) -> f32 { let l = clamp(lod, 0.0, 8.999); return mix(net_level(atM, u32(l)), net_level(atM, u32(l) + 1u), fract(l)); }
