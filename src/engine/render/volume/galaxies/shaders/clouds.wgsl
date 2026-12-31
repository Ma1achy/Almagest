const GAL_CLOUDS_A_CELL: u32 = 12u;
const GAL_CLOUD_ROWS: u32 = 4u;

const GAL_CLOUD_READS: f32 = 8.0;
const GAL_CLOUD_READ_PX: f32 = 6.0;
const GAL_CLOUD_HALF: f32 = 2.2;

struct GalScreen {
  at: f32,
  depth: f32,
}

// source: good-march vt-sample.wgsl vt_prims_march, a Gaussian cloud is one screen where the ray passes nearest.
fn galCloudScreen(base: u32, row: u32, o: vec3f, d: vec3f, begin: f32, to: f32, pixel: f32) -> GalScreen {
  let r0 = volume_store[row];
  let r1 = volume_store[row + 1u];
  let r2 = volume_store[row + 2u];
  let r3 = volume_store[row + 3u];
  let none = GalScreen(-1.0, 0.0);
  let oc = o - r0.xyz;
  let u0 = vec3f(dot(oc, r1.xyz) / r1.w, dot(oc, r2.xyz) / r2.w, dot(oc, r3.xyz) / r3.w);
  let v = vec3f(dot(d, r1.xyz) / r1.w, dot(d, r2.xyz) / r2.w, dot(d, r3.xyz) / r3.w);
  let vv = max(dot(v, v), 1e-30);
  let at = -dot(u0, v) / vv;
  if (at < begin || at >= to) { return none; }
  let miss = u0 + at * v;
  let qq = dot(miss, miss);
  if (qq > 30.0) { return none; }
  let big = max(r1.w, max(r2.w, r3.w));
  let fine = max(at * pixel, 0.02 * big);
  let beam = select(1e20, 0.0349207695 * length(r0.xyz - galHead(base, GALAXY_HEAD_BUBBLE0).xyz), galHead(base, GALAXY_HEAD_BUBBLE1).w > 0.0);
  let coarse = max(fine, min(2.0 * big, beam));
  // source: OURS, a cloud that fills many pixels is read along its depth, for one slice of a field of sheets shows them as lines of one width; the slices stand still and sharp, since a drawn depth makes grain and a wide one a blur
  let long = 1.0 / sqrt(vv);
  let reads = u32(clamp(long / (GAL_CLOUD_READ_PX * fine), 1.0, GAL_CLOUD_READS));
  var gas = 0.0;
  var mean = 0.0;
  var held = 0.0;
  for (var i = 0u; i < reads; i++) {
    let x = select(0.0, GAL_CLOUD_HALF * (2.0 * (f32(i) + 0.5) / f32(reads) - 1.0), reads > 1u);
    let w = exp(-0.5 * x * x);
    let threads = galThreads(base, o + (at + x * long) * d, fine, coarse);
    gas += w * threads.fine;
    mean += w * threads.coarse;
    held += w;
  }
  let middle = r0.w / max(GAL_TWO_PI * r1.w * r2.w * r3.w, 1e-18);
  return GalScreen(at, middle * exp(-0.5 * qq) / sqrt(vv) * gas / max(mean, 1e-3 * held));
}
