// #import ./radiance.wgsl
// #import ../shaders/srgb.wgsl
// #import ../shaders/spread.wgsl

struct ExposeParams {
  width: u32, height: u32, mode: u32, binCount: u32,
  gain: f32, requestedRefWm2Sr: f32, whiteQuantile: f32, midQuantile: f32,
  grey: f32, contrast: f32, latitude: f32, toe: f32,
  knee: f32, whiteScale: f32, logMin: f32, logMax: f32,
  rowStart: u32, rowCount: u32, blockPx: u32, pad1: u32,
  red: vec4f, green: vec4f, blue: vec4f,
}

@group(0) @binding(0) var<uniform> expose_cfg: ExposeParams;
@group(0) @binding(1) var<storage, read> radiance_in: array<RadiancePixel>;
@group(0) @binding(2) var<storage, read_write> meter_buf: array<atomic<u32>>;
@group(0) @binding(3) var<storage, read_write> screen_buf: array<u32>;

const METER_LIT_IDX: u32 = 256u;
const METER_SAMPLES_IDX: u32 = 257u;
const METER_MAX_SAMPLES_IDX: u32 = 258u;
const METER_REF_IDX: u32 = 259u;
// source: OURS, beside the count of each bin stand the sums of the places of its light in it and of their squares
const METER_SUMS: u32 = 260u;
const METER_SQUARES: u32 = 516u;
const METER_ALL: u32 = 772u;
// source: OURS, 127 steps for each of the 33 million pixels of an 8K picture fill a word and no more
const METER_STEPS = 127.0;
fn meter_halvings(cfg: ExposeParams) -> u32 { return spread_halvings(f32(cfg.width) * f32(cfg.height), METER_STEPS); }

fn screen_rgb(light: vec3f) -> vec3f {
  return vec3f(dot(expose_cfg.red.xyz, light), dot(expose_cfg.green.xyz, light), dot(expose_cfg.blue.xyz, light));
}

// source: neutral film response curve matching camera/graph/film-curve.ts.
fn neutral_film_tone(y: f32, cfg: ExposeParams) -> f32 {
  let shifted = max(y - cfg.toe, 0.0) * cfg.grey / (cfg.grey - cfg.toe) + 1e-9;
  let q = pow(shifted, cfg.contrast);
  return clamp(q / (q + cfg.knee) * cfg.whiteScale, 0.0, 1.0);
}

fn meter_quantile_wm2sr(share: f32, lit: u32, cfg: ExposeParams) -> f32 {
  let want = share * f32(lit - 1u);
  var cum = 0.0;
  let span = cfg.logMax - cfg.logMin;
  let bins = cfg.binCount;
  for (var i = 0u; i < bins; i++) {
    let c = f32(atomicLoad(&meter_buf[i]));
    if (c > 0.0 && cum + c > want) {
      let rank = clamp((want - cum + 0.5) / c, 0.0, 1.0);
      let mean = f32(atomicLoad(&meter_buf[METER_SUMS + i])) / c;
      let square = f32(atomicLoad(&meter_buf[METER_SQUARES + i])) * exp2(f32(meter_halvings(cfg))) / c;
      let place = spread_place(mean, square, rank, METER_STEPS);
      let logVal = cfg.logMin + (f32(i) + place) / f32(bins) * span;
      return exp2(logVal);
    }
    cum += c;
  }
  return exp2(cfg.logMax);
}

@compute @workgroup_size(64, 1, 1)
fn meterClear(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x < METER_ALL) {
    atomicStore(&meter_buf[gid.x], 0u);
  }
}

struct MeterRun { bin: u32, count: u32, sum: u32, squares: u32 }
fn meter_add(run: MeterRun, halvings: u32) {
  if (run.count == 0u) { return; }
  atomicAdd(&meter_buf[run.bin], run.count);
  atomicAdd(&meter_buf[METER_SUMS + run.bin], run.sum);
  atomicAdd(&meter_buf[METER_SQUARES + run.bin], spread_halved(run.squares, halvings));
}

@compute @workgroup_size(8, 8, 1)
fn meterBins(@builtin(global_invocation_id) gid: vec3u) {
  let blockPx = max(1u, expose_cfg.blockPx);
  let x0 = gid.x * blockPx;
  let y0 = expose_cfg.rowStart + gid.y * blockPx;
  let yEnd = min(expose_cfg.height, expose_cfg.rowStart + expose_cfg.rowCount);
  if (x0 >= expose_cfg.width || y0 >= yEnd) { return; }
  let xEnd = min(expose_cfg.width, x0 + blockPx);
  let yStop = min(yEnd, y0 + blockPx);
  let invSpan = 1.0 / (expose_cfg.logMax - expose_cfg.logMin);

  var localLit = 0u;
  var localSamples = 0u;
  var localMaxSamples = 0u;
  let halvings = meter_halvings(expose_cfg);
  var run = MeterRun(0u, 0u, 0u, 0u);

  for (var py = y0; py < yStop; py++) {
    let rowBase = py * expose_cfg.width;
    for (var px = x0; px < xEnd; px++) {
      let pix = radiance_in[rowBase + px];
      localSamples += pix.samples;
      localMaxSamples = max(localMaxSamples, pix.samples);
      let lum = rec709_luma(screen_rgb(pix.radiance));
      if (lum > 0.0 && !pic_unsound(pix.radiance)) {
        localLit += 1u;
        let t = clamp((log2(lum) - expose_cfg.logMin) * invSpan, 0.0, 0.999999);
        let place = t * f32(expose_cfg.binCount);
        let bin = min(expose_cfg.binCount - 1u, u32(floor(place)));
        let step = u32(round(METER_STEPS * clamp(place - f32(bin), 0.0, 1.0)));
        if (run.count > 0u && bin != run.bin) {
          meter_add(run, halvings);
          run = MeterRun(bin, 0u, 0u, 0u);
        }
        run = MeterRun(bin, run.count + 1u, run.sum + step, run.squares + step * step);
      }
    }
  }
  meter_add(run, halvings);
  if (localLit > 0u) { atomicAdd(&meter_buf[METER_LIT_IDX], localLit); }
  if (localSamples > 0u) { atomicAdd(&meter_buf[METER_SAMPLES_IDX], localSamples); }
  if (localMaxSamples > 0u) { atomicMax(&meter_buf[METER_MAX_SAMPLES_IDX], localMaxSamples); }
}

@compute @workgroup_size(1, 1, 1)
fn meterSolve() {
  if (expose_cfg.requestedRefWm2Sr > 0.0) {
    atomicStore(&meter_buf[METER_REF_IDX], bitcast<u32>(expose_cfg.requestedRefWm2Sr));
    return;
  }
  let lit = atomicLoad(&meter_buf[METER_LIT_IDX]);
  if (lit == 0u) {
    atomicStore(&meter_buf[METER_REF_IDX], 0u);
    return;
  }
  let mid = meter_quantile_wm2sr(expose_cfg.midQuantile, lit, expose_cfg);
  let hi = meter_quantile_wm2sr(expose_cfg.whiteQuantile, lit, expose_cfg);
  let refWm2Sr = max(mid, hi / exp2(expose_cfg.latitude));
  atomicStore(&meter_buf[METER_REF_IDX], bitcast<u32>(refWm2Sr));
}

@compute @workgroup_size(8, 8, 1)
fn developScreen(@builtin(global_invocation_id) gid: vec3u) {
  let py = expose_cfg.rowStart + gid.y;
  if (gid.x >= expose_cfg.width || gid.y >= expose_cfg.rowCount || py >= expose_cfg.height) { return; }
  let idx = py * expose_cfg.width + gid.x;
  if (idx == 0u) { screen_buf[0] = expose_cfg.width; }
  let pix = radiance_in[idx];
  if (expose_cfg.mode == 1u) {
    let most = atomicLoad(&meter_buf[METER_MAX_SAMPLES_IDX]);
    let shade = select(0.0, f32(pix.samples) / f32(most), most > 0u);
    screen_buf[1u + idx] = pack4x8unorm(vec4f(shade, shade, shade, 1.0));
    return;
  }
  let refWm2Sr = bitcast<f32>(atomicLoad(&meter_buf[METER_REF_IDX]));
  let seen = screen_rgb(pix.radiance);
  let lum = rec709_luma(seen);
  if (refWm2Sr > 0.0 && lum > 0.0 && !pic_unsound(pix.radiance)) {
    let scaled = lum / refWm2Sr * expose_cfg.grey * expose_cfg.gain;
    let mapped = neutral_film_tone(scaled, expose_cfg);
    let rgb = linear_to_srgb(seen * (mapped / lum));
    screen_buf[1u + idx] = pack4x8unorm(vec4f(rgb, 1.0));
  } else {
    screen_buf[1u + idx] = pack4x8unorm(vec4f(0.0, 0.0, 0.0, 1.0));
  }
}
