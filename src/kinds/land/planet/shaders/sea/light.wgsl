// #import ../../../../../core/math/integration/erf.wgsl
// #import ./common.wgsl
// #import ./read.wgsl
@group(2) @binding(0) var t_rest: texture_2d<f32>;
@group(2) @binding(1) var t_fold: texture_2d_array<f32>;
@group(2) @binding(2) var<storage, read> level_: array<f32>;
@group(2) @binding(3) var t_dome: texture_2d<f32>;
@group(2) @binding(4) var t_haze: texture_2d_array<f32>;
@group(2) @binding(5) var t_share: texture_2d<f32>;
@group(2) @binding(6) var o_sea: texture_storage_2d<rgba16float, write>;
// #import ../../../../../core/physics/light/fresnel.wgsl
fn sea_mirror(c: f32) -> f32 { return fresnel(c, W.sky.w); }
fn dome(d: vec3f, wide: f32) -> vec3f { let h = length(d.xy); let v = sqrt(atan2(max(d.z, 0.0), h) / (0.5 * PI)); let size = vec2f(textureDimensions(t_dome)); let tex = max(2.0 * PI * h / size.x, PI * max(v, 0.06) / size.y); let lod = clamp(log2(max(wide / tex, 1.0)), 0.0, 5.0); let half_ = 0.5 * exp2(ceil(lod)) / size.y; return textureSampleLevel(t_dome, s_tile, vec2f(atan2(d.y, d.x) / (2.0 * PI) + 1.0, clamp(v, half_, 1.0 - half_)), lod).rgb; }
fn smith(c: f32, s2: f32) -> f32 { let v = max(c / sqrt(2.0 * s2 * max(1.0 - c * c, 1e-9)), 0.02); return select(0.5 * (exp(-v * v) / (v * 1.7724539) - erfc(v)), 0.0, v > 2.5); }
fn lace(x: vec2f, fp: f32, s: u32) -> f32 { var v = 0.0; let L = array(1.7, 0.55, 0.17, 0.05); let w = array(0.5, 0.38, 0.3, 0.2); for (var k = 0; k < 4; k++) { let g = smoothstep(1.0, 2.5, L[k] / fp); if (g <= 0.0) { break; } let q = 0.35 * noise2(x / (1.4 * L[k]), s + 7u); v += w[k] * g * (1.0 - abs(noise2(x / L[k] + vec2f(q, -q), s + u32(k))) * 1.25); } return v; }
struct Foam { cover: f32, deep: f32, fresh: f32, tex: f32, lit: f32 }
fn foam_at(x: vec2f, U: f32, fp: f32) -> Foam {
  var o = Foam(0.0, 0.0, 0.0, 1.0, 1.0); let f1 = smoothstep(1.2, 0.5, fp); let f2 = smoothstep(0.35, 0.12, fp); if (W.foam.w < 0.5 || U < 3.5) { return o; } let share = min(0.55, 3.84e-6 * pow(U, 3.41) * smoothstep(3.5, 5.5, U)); if (share <= 0.0) { return o; } var left = 1.0; var dp = 0.0; let n = f32(textureDimensions(t_fold).x); let last = u32(W.num.w) - 1u; let sg = W.foam.x;
  for (var q = 0u; q <= last; q++) { let l = W.froth[q]; let tx = 2.0 * l.z / n; let p = (x - l.xy) / l.z; let e = max(abs(p.x), abs(p.y)); if (e > 0.985 || (fp > 3.0 * tx && q < last)) { continue; } let k = left * smoothstep(0.98, 0.8, e) * select(1.0, smoothstep(3.0, 1.5, fp / tx), q < last); if (k <= 0.0) { continue; } left -= k;
    let t = clamp((p * 0.5 + 0.5) * n - 0.5, vec2f(0.0), vec2f(n - 1.001)); let i = vec2i(t); let r = t - vec2f(i); var G = mix(mix(textureLoad(t_fold, i, q, 0).x, textureLoad(t_fold, i + vec2i(1, 0), q, 0).x, r.x), mix(textureLoad(t_fold, i + vec2i(0, 1), q, 0).x, textureLoad(t_fold, i + vec2i(1, 1), q, 0).x, r.x), r.y);
    if (W.foam.y > 0.0) { let c = cos(W.foam.z); let s = sin(W.foam.z); let u = c * x.x + s * x.y; let v = c * x.y - s * x.x; G += 0.8 * sg * W.foam.y * (0.7 * noise2(vec2f(u / 210.0, v / 16.0 + 0.6 * noise2(vec2f(u / 90.0, v / 40.0), 31u)), 32u) * smoothstep(1.0, 3.0, 16.0 / fp) + 0.5 * noise2(vec2f(u / 60.0, v / 4.5 + 0.5 * noise2(vec2f(u / 30.0, v / 12.0), 33u)), 34u) * smoothstep(1.0, 3.0, 4.5 / fp)); }
    let b = clamp(share * 0.92 / 0.6 * 512.0, 0.0, 510.999); let bi = u32(b); let lev = mix(level_[q * 512u + bi], level_[q * 512u + bi + 1u], b - f32(bi)); let x0 = (G - lev) / (0.32 * sg); let near = smoothstep(0.7, 0.2, fp); var a = x0 - 0.35; if (near > 0.0) { a = x0 + 1.9 * near * (lace(x, fp, 5u) - 0.5); } let big = smoothstep(9.0, 3.5, max(tx, 0.6 * fp));
    o.cover += k * mix(share, mix(smoothstep(-1.0, 1.4, a), smoothstep(-0.8, 1.5, a), near), big); dp += k * mix(share, clamp(0.75 + 0.35 * x0, 0.0, 1.0), big); o.fresh += k * big * clamp(0.35 + 0.45 * x0, 0.0, 1.0); if (left < 0.001) { break; } }
  o.cover += left * share; dp += left * share; o.deep = dp * dp; if (o.cover > 0.01 && f1 > 0.0) { let a = noise2(x / 0.75, 61u); let b = noise2(x / 0.22, 62u); o.tex = 0.94 + 0.09 * f1 * a + 0.08 * f2 * b; o.lit = max(0.2, 1.0 + 0.22 * f1 * a + 0.2 * f2 * b); } return o;
}
@compute @workgroup_size(8, 8) fn light(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= vec2f(W.f.w, W.u.w))) { return; } let px = W.eye.y; let R = W.eye.z; let c0 = (vec2f(id.xy) + 0.5 - 0.5 * vec2f(W.f.w, W.u.w)) * px; let d = normalize(W.f.xyz + W.r.xyz * c0.x - W.u.xyz * c0.y); var rest = textureLoad(t_rest, id.xy, 0).xy; var X: vec2f; var m = vec3f(0.0); let far_ = rest.x > 9e8;
  if (far_) { let B = (R + W.eye.x) * d.z; let C = W.eye.x * (2.0 * R + W.eye.x); let q = B * B - C; if (q < 0.0 || d.z >= 0.0 || W.eye.x < 250.0) { textureStore(o_sea, id.xy, vec4f(0.0)); return; } rest = d.xy * (C / (-B + sqrt(q))); X = rest; } else { m = moved(rest, max(length(rest) * px * 1.2, 0.004)); X = rest + m.yz; }
  let gd = length(X) + 1e-6; let z = m.x - gd * gd / (2.0 * R) - W.eye.x; let T = length(vec2f(gd, z)); let up = vec3f(X / R, sqrt(max(1.0 - gd * gd / (R * R), 1e-4))); let v = -vec3f(X, z) / T; let e = X / gd; let fp = max(T * px, 0.002); let S = W.star.xyz;
  let cm = max(dot(v, up), 1e-4); let a = slopes(rest, max(fp * 6.0, 0.02), max(fp * 6.0, 0.02), e, false); let cl = clamp(cm - dot(a.s, v.xy), 0.02, 1.0); let long = min(fp / cl, 40.0 * fp); let o = slopes(rest, fp * 0.85, max(min(long, 16.0 * fp), fp) * 0.85, e, false);
  let ax = 1.0 + o.st.x; let ay = 1.0 + o.st.y; let det = max(ax * ay - o.st.z * o.st.z, 0.12); let s = clamp(vec2f(ay * o.s.x - o.st.z * o.s.y, ax * o.s.y - o.st.z * o.s.x) / det, vec2f(-3.0), vec2f(3.0)) - up.xy / up.z;
  let v1 = o.v.x * e.x * e.x + 2.0 * o.v.z * e.x * e.y + o.v.y * e.y * e.y + 1e-6; let v2 = o.v.x * e.y * e.y - 2.0 * o.v.z * e.x * e.y + o.v.y * e.x * e.x + 1e-6; let s1 = dot(s, e); let s2 = s.y * e.x - s.x * e.y; let sd = sqrt(v1); let hv = -length(v.xy); let wide = 2.0 * sqrt(v2) * (v.z + 0.12);
  var refl = vec3f(0.0); var Fr = 0.0; var sw = 0.0; let one = sd < 0.004;
  for (var q = -1; q < 2; q++) { if (one && q != 0) { continue; } let m1 = s1 + select(f32(q) * 1.7320508 * sd, 0.0, one); let wq = select(select(1.0 / 6.0, 2.0 / 3.0, q == 0), 1.0, one); let il = 1.0 / sqrt(1.0 + m1 * m1 + s2 * s2); let ch = (v.z - hv * m1) * il; if (ch <= 0.001) { continue; }
    let F0 = sea_mirror(ch); let k = 2.0 * ch * il; let n = -(m1 * e + s2 * vec2f(-e.y, e.x)); var r = vec3f(k * n - v.xy, k - v.z); var dim = 1.0; let wt = wq * ch / il; if (r.z < 0.01) { dim = 1.0 - 0.55 * smoothstep(0.01, -0.35, r.z); r.z = abs(r.z) + 0.02; } refl += wt * F0 * dim * dome(r, wide + select(0.9 * sd, 0.0, one)); Fr += wt * F0; sw += wt; }
  if (sw > 0.0) { refl /= sw; Fr /= sw; }
  let near = abs(X) / 16000.0; var sun = W.sun.w; if (max(near.x, near.y) < 0.996) { sun = textureSampleLevel(t_share, s_clamp, X / 32000.0 + 0.5, 0.0).x; }
  var gl = 0.0; if (sun > 0.002 && S.z > -0.02) { let h = S + v; if (h.z > 1e-3) { let q = -h.xy / h.z - s; let w = W.star.w * W.star.w / 14.0 + 1.5e-5; let A = o.v.x + w; let D = o.v.y + w; let B = o.v.z; let dt = max(A * D - B * B, 1e-12); let x = (D * q.x * q.x - 2.0 * B * q.x * q.y + A * q.y * q.y) / (2.0 * dt); if (x < 14.0) { let hl = length(h); let c2 = (h.z / hl) * (h.z / hl); let mv = max(v.z - dot(v.xy, s), 0.03); gl = sea_mirror(dot(h, v) / hl) * exp(-x) / (2.0 * PI * sqrt(dt)) / (4.0 * mv * c2 * c2) * sun / (1.0 + smith(clamp(S.z, 0.0, 1.0), 0.5 * (A + D)) + smith(clamp(v.z, 0.0, 1.0), 0.5 * (A + D))); } } }
  let mu = max((S.z - dot(S.xy, s)) / sqrt(1.0 + dot(s, s)), 0.0); let dn = 1.0 - Fr; let h = m.x / max(W.water.w, 0.05); let back = clamp(-dot(S.xy, v.xy), 0.0, 1.0); let wedge = clamp(s1 * 1.6, 0.0, 1.0) * smoothstep(-0.1, 0.75, h) * back * back * clamp(1.0 - S.z, 0.0, 1.0); let th = 0.35 * W.water.w * (1.2 - h) + 0.15;
  let f = foam_at(rest, o.w.G, max(fp, long / 6.0) * 0.85); let fo = f.cover * 0.97; let bu = clamp(f.deep, 0.0, 1.0) * 0.55; let E = W.sun.rgb; let K = W.sky.rgb; let Rw = mix(W.water.rgb, W.bubble.rgb, bu); let Ed = E * sun * max(S.z, 0.0) + K;
  let water = Ed / PI * Rw * dn / 0.95 + E * sun * 0.075 * wedge * exp(-W.soak.rgb * th * 1.6 - 0.12 * th) * dn * (0.25 + 3.0 * W.water.rgb); let froth = (0.3 + 0.42 * f.fresh) * f.tex / PI * (E * sun * (0.25 * max(S.z, 0.0) + 0.75 * mu * f.lit) + K);
  var L = mix(refl + gl * E + water, froth, fo); let hs = max(length(S.xy), 1e-6); let hz = vec2f(acos(clamp(dot(X, S.xy) / (gd * hs), -1.0, 1.0)) / PI, sqrt(gd / W.more.x)); let dim = vec2f(textureDimensions(t_haze)); let uv = (hz * (dim - 1.0) + 0.5) / dim; L = L * textureSampleLevel(t_haze, s_clamp, uv, 1u, 0.0).rgb + textureSampleLevel(t_haze, s_clamp, uv, 0u, 0.0).rgb;
  textureStore(o_sea, id.xy, vec4f(min(L, vec3f(6e4)), 1.0));
}
