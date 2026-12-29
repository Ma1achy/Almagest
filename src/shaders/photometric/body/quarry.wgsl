// Astrophage in the clouds of the world it quarries (star-life/quarry.ts), as a plain sphere's light. The texture holds two maps of the crowd one above the other, six faces each in two rows of three, and behind them rows of
// numbers: ball, places a side (0: none yet), depth over the ball, share of the way to the second map; the study's axes on the view's, with the turns of the air since the first map and until the second; what the clean cloud keeps;
// light of the shells' heat; of the cloud's top at the equator and at the poles.
@group(0) @binding(21) var hole_seen: texture_2d<u32>;
fn quarry_row(i: u32) -> vec4f { let y = textureDimensions(hole_seen).y - 1u; return bitcast<vec4f>(vec4u(textureLoad(hole_seen, vec2u(4u * i, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 1u, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 2u, y), 0).x, textureLoad(hole_seen, vec2u(4u * i + 3u, y), 0).x)); }
fn quarry_here(b: Ball) -> bool { return textureDimensions(hole_seen).x > 8u && quarry_row(0u).x == f32(b.id); }
// Where the air over a place was, so many days before: back along the wind (quarry.ts, crowdAt).
fn quarry_back(n: vec3f, days: f32) -> vec3f { let la = asin(clamp(n.z, -1.0, 1.0)); let s = sin(1.4 * la); let lb = 2.0 * atan(tan(clamp(la, -1.5, 1.5) * 0.5) * exp(-0.11 * days)); let lo = atan2(n.y, n.x) - (1.0 + 0.35 * s * s) / 4.4 * 6.2831853 * days; return vec3f(cos(lb) * cos(lo), cos(lb) * sin(lo), sin(lb)); }
fn quarry_read(n: vec3f, side: f32, second: f32) -> f32 {
  let a = abs(n); var face = 0u; var p = vec2f(0.0);
  if (a.x >= a.y && a.x >= a.z) { face = u32(n.x < 0.0); p = n.yz / a.x; } else if (a.y >= a.z) { face = 2u + u32(n.y < 0.0); p = n.xz / a.y; } else { face = 4u + u32(n.z < 0.0); p = n.xy / a.z; }
  let q = clamp((atan(p) * 0.63661977 + 0.5) * (side - 1.0), vec2f(0.0), vec2f(side - 1.001)); let i = vec2u(q); let f = q - floor(q); let o = i + vec2u(vec2f(f32(face % 3u), f32(face / 3u) + 2.0 * second) * side);
  let r = vec4f(bitcast<f32>(textureLoad(hole_seen, o, 0).x), bitcast<f32>(textureLoad(hole_seen, o + vec2u(1u, 0u), 0).x), bitcast<f32>(textureLoad(hole_seen, o + vec2u(0u, 1u), 0).x), bitcast<f32>(textureLoad(hole_seen, o + vec2u(1u, 1u), 0).x));
  return mix(mix(r.x, r.y, f.x), mix(r.z, r.w, f.x), f.y);
}
fn quarry_smooth(x: f32) -> f32 { let t = clamp((x + 0.05) / 0.30, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
// Light sent back by a deep cloud with black cells stirred into its top (cloudLight), over that of a white card.
fn quarry_cloud(mu: f32, lit: f32, tau: f32, clean: vec3f) -> vec3f {
  let k = 1.0 - clean * clean; let w = k / (1.0 + k * (tau / 4.0)); let g = sqrt(max(1.0 - w, vec3f(0.0))); let m = max(mu, 0.02); let m0 = max(lit, 0.0); let v = 1.0 - exp(-0.035 / m);
  let r = w * (0.25 * m0 / (m0 + m) * (1.0 + 2.0 * m) * (1.0 + 2.0 * m0)) / ((1.0 + 2.0 * m * g) * (1.0 + 2.0 * m0 * g)); return 4.0 * (r * (1.0 - 0.8 * v) + 0.13 * v * sqrt(m0));
}
fn quarry_leaving(b: Ball, normal: vec3f, mu: f32) -> vec3f {
  let head = quarry_row(0u); let x = quarry_row(1u); let y = quarry_row(2u); let z = quarry_row(3u); let n = vec3f(dot(x.xyz, normal), dot(y.xyz, normal), dot(z.xyz, normal)); var tau = 0.0;
  if (head.y > 0.0 && head.z > 0.0) { tau = quarry_read(quarry_back(n, x.w), head.y, 0.0); if (head.w > 0.0) { tau = mix(tau, quarry_read(quarry_back(n, y.w), head.y, 1.0), head.w); } tau *= head.z; } else { tau = head.z; }
  let hidden = 1.0 - exp(-tau / max(mu, 0.1)); let pole = n.z * n.z * n.z * n.z; let cool = quarry_row(6u).rgb; let cold = quarry_row(7u).rgb;
  var sum = mix(mix(cool, cold, pole) * (0.55 + 0.45 * mu), quarry_row(5u).rgb, hidden);
  for (var k = 0u; k < view.sources; k++) { let l = light_at(BodyPoint(b.id, normal, 0.0, 0.0), k); let up = dot(normal, l.dir); sum += l.whole / 3.14159265 * quarry_cloud(mu, quarry_smooth(up) * max(up, 0.012), tau, quarry_row(4u).rgb); }
  return sum;
}
