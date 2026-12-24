// Test-only column march through VolumeSampler v1 (the tree side of the R1 /
// brick-error gate). Same rays and the same log-spaced sample grid as
// vt-reference.wgsl, so per-ray differences are brick error, not quadrature.
// #import ../../src/shaders/photometric/volume/vt-sample.wgsl

struct RefRay { o: vec4f, d: vec4f, f: vec4f }
@group(0) @binding(0) var<storage, read> c_rays: array<RefRay>;
@group(0) @binding(1) var<storage, read_write> c_out: array<vec4f>;   // tau: disc field (sheets + clumped), prims, halo; samples

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if (i >= arrayLength(&c_rays)) { return; }
  let rr = c_rays[i];
  let n = u32(rr.f.y);
  let t0 = max(rr.o.w, 1e-7);
  let t1 = rr.d.w;
  let span_ln = log(t1 / t0);
  var ray: VtRay;
  ray.o = rr.o.xyz; ray.t0 = t0; ray.d = rr.d.xyz; ray.t1 = t1; ray.fp0 = 0.0; ray.fp_rate = rr.f.x; ray.jitter = 0.5;
  var c = vt_begin(ray);
  var tau = 0.0;
  var prim = 0.0;
  var halo = 0.0;
  var samples = 0u;
  var k = 0u;
  var hits: VtPrimHits;
  for (var it = 0u; it < 100000u; it++) {
    let s = vt_next(&c, false);
    if (s.n == 0u) { break; }
    if (vt_prims(s, ray, &hits) > 0u) {
      for (var h = 0u; h < hits.n; h++) { prim += hits.hit[h].tau_v; }
    }
    // Samples of the reference grid whose midpoint falls in this span.
    loop {
      if (k >= n) { break; }
      let ta = t0 * exp(span_ln * f32(k) / f32(n));
      let tb = t0 * exp(span_ln * f32(k + 1u) / f32(n));
      let t = 0.5 * (ta + tb);
      if (t >= s.t1) { break; }
      k++;
      if (t < s.t0) { continue; }
      let x = vt_sample(s, ray.o + ray.d * t, ray.fp_rate * t, VT_DUST | VT_GAMER);
      let kv = vt_band(s.sys[0], 0u).y * vt_band(s.sys[0], 0u).w * (tb - ta);
      tau += (x.kappa.x + x.kappa.y + x.kappa.z + x.kappa.w + x.kappa_clumped) * kv;
      halo += x.kappa_halo * kv;
      samples++;
    }
  }
  c_out[i] = vec4f(tau, prim, halo, f32(samples));
}
