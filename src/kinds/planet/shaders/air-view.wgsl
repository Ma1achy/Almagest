// Fills the camera's air table, ten wavelengths at a time, from planet-atmospheres' solved light. Once a frame, whatever the picture's size.
// #import ./common.wgsl
// #import ./air-common.wgsl
@group(1) @binding(0) var<storage, read> A: array<f32>;     // the solver's tables as exported, header first
@group(1) @binding(1) var o_smooth: texture_storage_3d<rgba16float, write>;
@group(1) @binding(2) var o_peak: texture_storage_3d<rgba16float, write>;
@group(1) @binding(3) var o_through: texture_storage_3d<rgba16float, write>;
// offsets, filled by the host: r, at, ax, th, rgb*E, E*rgb inverse sum, first wavelength block, stride, and inside a block: ext, sca, g3, comp, tau, M, phase
@group(1) @binding(4) var<uniform> O: array<vec4u, 5>;
fn seek(base: u32, n: u32, x: f32) -> vec2f { var lo = 0u; var hi = n - 1u; for (; hi - lo > 1u;) { let m = (lo + hi) >> 1u; if (A[base + m] <= x) { lo = m; } else { hi = m; } } return vec2f(f32(lo), clamp((x - A[base + lo]) / (A[base + hi] - A[base + lo]), 0.0, 1.0)); }
@compute @workgroup_size(8, 8) fn fill(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(o_smooth); if (id.x >= dim.x || id.y >= dim.y) { return; }
  let R = P.eye.w; let half_v = dim.y / 2u; let sky = id.y >= half_v; let v = (f32(id.y % half_v)) / f32(half_v - 1u); let r = R + P.fwd.w; let above = P.fwd.w > P.star.w;
  // direction: angle from straight down, set from how far the ray passes from the centre
  let rt = R + P.star.w; var s: f32; var c: f32;
  if (above) { let b = select(R * (1.0 - v * v), R + (rt - R) * v * v * 0.99999, sky); s = b / r; c = -sqrt(max(1.0 - s * s, 0.0)); }
  else { let h = sqrt(max(P.fwd.w * (P.fwd.w + 2.0 * R), 0.0)) / r; if (sky) { c = -h + v * v * (1.0 + h); } else { c = -h - v * v * (1.0 - h); } s = sqrt(max(1.0 - c * c, 0.0)); }
  // azimuth from the star, denser near it
  let u = f32(id.x) / f32(dim.x - 1u); let az = PI * u * u * (3.0 - 2.0 * u);
  let up = vec3f(0.0, 0.0, 1.0); let ms0 = P.star.z; let ss = sqrt(max(1.0 - ms0 * ms0, 0.0));
  // plane geometry: star in the x-z plane
  let d = vec3f(s * cos(az), s * sin(az), c); let l = vec3f(ss, 0.0, ms0); let cs = dot(d, l); let o = vec3f(0.0, 0.0, P.fwd.w);
  let b = r * s; let od = r * c; let da = sqrt(max((rt - b) * (rt + b), 0.0)); var t0 = max(-od - da, 0.0); var t1 = -od + da;
  if (!sky) { if (P.fwd.w < 2000.0) { let q = sqrt(max(od * od - P.fwd.w * (P.fwd.w + 2.0 * R), 0.0)); t1 = P.fwd.w * (P.fwd.w + 2.0 * R) / max(-od + q, 1e-6); } else { t1 = -od - sqrt(max((R - b) * (R + b), 0.0)); } }
  let nr = O[0].x; let nat = O[0].y; let nax = O[0].z; let nc = O[0].w; let nth = O[1].x; let blk = O[1].y; let stride = O[1].z; let mat_ = O[1].w; let qq = seek(O[2].w, nth, acos(clamp(cs, -1.0, 1.0)));
  var ta: array<f32, 10>; var ls: array<f32, 10>; var lp: array<f32, 10>; for (var i = 0u; i < 10u; i++) { ta[i] = 1.0; ls[i] = 0.0; lp[i] = 0.0; }
  let n = dim.z; let sub = 2u; var t = t0;
  for (var k = 0u; k < n; k++) {
    var acc = vec3f(0.0); var pk = vec3f(0.0); var th = vec3f(0.0); var white = vec3f(0.0);
    for (var i = 0u; i < 10u; i++) { let w = vec3f(A[mat_ + i * 3u], A[mat_ + i * 3u + 1u], A[mat_ + i * 3u + 2u]); acc += w * ls[i]; pk += w * lp[i]; th += w * ta[i]; white += w; }
    textureStore(o_smooth, vec3u(id.xy, k), vec4f(acc, 1.0)); textureStore(o_peak, vec3u(id.xy, k), vec4f(pk, 1.0)); textureStore(o_through, vec3u(id.xy, k), vec4f(th / white, 1.0));
    if (k == n - 1u) { break; }
    for (var j = 0u; j < sub; j++) {
      let f = (f32(k) + f32(j + 1u) / f32(sub)) / f32(n - 1u); let te = t0 + (t1 - t0) * select(f * f, f, above); let dt = te - t; let m = o + d * (t + 0.5 * dt); t = te;
      let z = clamp(height_of(m), 0.001, P.star.w); let um = up_at(m); let mu = dot(um, l); let rm = R + z;
      let a = seek(O[2].x, nr, rm * 1000.0); let q = seek(O[2].y, nat, mu); let x = seek(O[2].z, nax, mu); let ia = u32(a.x);
      let h = sqrt(max(z * (z + 2.0 * R), 0.0)) / rm; let lit = smoothstep(-0.0052, 0.0052, mu + h); let dz = dot(um, d); let dh = (cs - mu * dz) / sqrt(max(1.0 - mu * mu, 1e-9));
      for (var i = 0u; i < 10u; i++) {
        let g = blk + i * stride; let ext = A[g + O[3].x + ia] * 1000.0; let sc = A[g + O[3].y + ia]; let g3 = A[g + O[3].z + ia]; let om = sc * 1000.0 / max(ext, 1e-30);
        let tb = g + O[4].x + ia * nat + u32(q.x); let tau = mix(mix(A[tb], A[tb + 1u], q.y), mix(A[tb + nat], A[tb + nat + 1u], q.y), a.y); let sun = lit * exp(-tau);
        let mb = g + O[4].y + (ia * nax + u32(x.x)) * 3u; let mn = nax * 3u; let w00 = (1.0 - a.y) * (1.0 - x.y); let w01 = (1.0 - a.y) * x.y; let w10 = a.y * (1.0 - x.y); let w11 = a.y * x.y;
        let J = A[mb] * w00 + A[mb + 3u] * w01 + A[mb + mn] * w10 + A[mb + mn + 3u] * w11; let Fu = A[mb + 1u] * w00 + A[mb + 4u] * w01 + A[mb + mn + 1u] * w10 + A[mb + mn + 4u] * w11; let Fs = A[mb + 2u] * w00 + A[mb + 5u] * w01 + A[mb + mn + 2u] * w10 + A[mb + mn + 5u] * w11;
        let gas = A[g + O[3].w + ia] * 1000.0; var hz = 0.0; for (var cc = 1u; cc < nc; cc++) { hz += A[g + O[3].w + cc * (nr - 1u) + ia] * 1000.0; }
        let ph = mix(A[g + O[4].w + u32(qq.x)], A[g + O[4].w + u32(qq.x) + 1u], qq.y); let w = (1.0 - exp(-ext * dt)) * ta[i]; let k4 = 1.0 / (4.0 * PI * max(ext, 1e-12));
        ls[i] += w * (gas * ph * k4 * sun + om * max(J - g3 * (Fu * dz + Fs * dh), 0.0)); lp[i] += w * hz * k4 * sun; ta[i] *= exp(-ext * dt);
      }
    }
  }
}
