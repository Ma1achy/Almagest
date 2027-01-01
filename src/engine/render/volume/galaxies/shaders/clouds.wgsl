const GAL_CLOUDS_A_CELL: u32 = 12u;
const GAL_CLOUD_ROWS: u32 = 4u;

// source: e0d9805e3 sample/gas.wgsl VT_CLOUD_FAINT, structure of a depth t changes the light by about t / 3, so that of a fainter cloud is not seen and it stays smooth
const GAL_CLOUD_FAINT: f32 = 5e-3;

// source: OURS, a Gaussian cloud ends where the square of its widths is 20, there it is thinner by GAL_CLOUD_EDGE = exp(-10); that much less all over it comes to nought without a step, and GAL_CLOUD_WHOLE = 1 - 11 exp(-10) gives it all its dust. The lists of the cells end there too, in maps.ts
const GAL_CLOUD_ENDS: f32 = 20.0;
const GAL_CLOUD_EDGE: f32 = 4.539993e-5;
const GAL_CLOUD_WHOLE: f32 = 0.9995006;

struct GalScreen {
  at: f32,
  depth: f32,
}

// source: good-march vt-sample.wgsl vt_prims_march, a Gaussian cloud is one screen where the ray passes nearest; e0d9805e3 sample/screens.wgsl cloud_screen_meet: round the eye it is the part that lies ahead.
fn galCloudScreen(base: u32, row: u32, o: vec3f, d: vec3f, start: f32, begin: f32, to: f32, pixel: f32) -> GalScreen {
  let r0 = volume_store[row];
  let r1 = volume_store[row + 1u];
  let r2 = volume_store[row + 2u];
  let r3 = volume_store[row + 3u];
  let none = GalScreen(-1.0, 0.0);
  let oc = o - r0.xyz;
  let u0 = vec3f(dot(oc, r1.xyz) / r1.w, dot(oc, r2.xyz) / r2.w, dot(oc, r3.xyz) / r3.w);
  let v = vec3f(dot(d, r1.xyz) / r1.w, dot(d, r2.xyz) / r2.w, dot(d, r3.xyz) / r3.w);
  let vv = max(dot(v, v), 1e-30);
  let nearest = -dot(u0, v) / vv;
  let at = max(nearest, start);
  if (at < begin || at >= to) { return none; }
  let miss = u0 + nearest * v;
  let qq = dot(miss, miss);
  if (qq >= GAL_CLOUD_ENDS) { return none; }
  let middle = r0.w / max(GAL_TWO_PI * r1.w * r2.w * r3.w, 1e-18);
  let mean = middle * (exp(-0.5 * qq) - GAL_CLOUD_EDGE) / GAL_CLOUD_WHOLE / sqrt(vv) * (0.5 - galGaussCdf((start - nearest) * sqrt(vv), 1.0));
  if (mean <= GAL_CLOUD_FAINT) { return GalScreen(at, mean); }
  let big = max(r1.w, max(r2.w, r3.w));
  let fine = max(at * pixel, 0.02 * big);
  let beam = select(1e20, 0.0349207695 * length(r0.xyz - galHead(base, GALAXY_HEAD_BUBBLE0).xyz), galHead(base, GALAXY_HEAD_BUBBLE1).w > 0.0);
  let threads = galThreads(base, o + at * d, fine, max(fine, min(2.0 * big, beam)));
  return GalScreen(at, mean * mix(1.0, threads.fine / max(threads.coarse, 1e-3), smoothstep(GAL_CLOUD_FAINT, 2.0 * GAL_CLOUD_FAINT, mean)));
}
