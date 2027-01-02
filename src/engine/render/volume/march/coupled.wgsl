// #import ../clouds/giver.wgsl
// source: planet-clouds-4 render.rs Scene::ray_, projected footprint, voxel and drainage-fog refinement in km.
struct CloudRegion {
  cfg: u32,
  axes: mat3x3f,
  offsetKm: vec3f,
  endKm: f32,
  present: bool,
  fromLeastKm: vec3f,
  sizeKm: vec3f,
  ray: vec3f,
  stepKm: f32,
  joinedLow: vec3f,
  joinedHigh: vec3f,
}

// source: cubic Hermite partition of unity over the three-sample support of airLevelInside.
fn cloudCoverage(region: CloudRegion, atKm: f32, footKm: f32) -> vec2f {
  if (!region.present || region.stepKm == 0.0) { return vec2f(f32(region.present) * airCloudsShown, 1e30); }
  let offset = region.fromLeastKm + region.ray * atKm;
  let nearest = min(offset + region.joinedLow * 1e9, region.sizeKm - offset + region.joinedHigh * 1e9);
  let gap = min(nearest.x, min(nearest.y, nearest.z));
  let size = region.sizeKm;
  let width = min(3.0 * max(region.stepKm, footKm), 0.5 * min(size.x, min(size.y, size.z)));
  let share = smoothstep(0.0, width, gap);
  let stride = max(nearest - vec3f(width), vec3f(width / 3.0)) / max(abs(region.ray), vec3f(1e-12));
  return vec2f(share * airCloudsShown, min(stride.x, min(stride.y, stride.z)));
}

struct CloudSample {
  lengthKm: f32,
  depth: f32,
  ice: f32,
  rain: f32,
  tx: f32,
  grown: bool,
  c: array<f32, 24>,
  reads: u32,
  refine: bool,
  detail: vec3i,
}

struct CloudOwed {
  sample: CloudSample,
  point: vec3f,
  depth: f32,
  air: vec4f,
}

fn cloudSample(cfg: u32, p: vec3f, dLocal: vec3f, t: f32, foot: f32, tc: f32, hz: f32, swap: f32, limitKm: f32, detail: vec3i) -> CloudSample {
  let z = cl_height(cfg, p);
  let mv = dot(cl_up(cfg, p), dLocal);
  let am = max(abs(mv), 0.012);
  let up = cl_up(cfg, p);
  let topKm = cl_top(cfg);
  let q = max(cl_quality(cfg), 0.1);
  let flags = giverFlags(cfg);
  let lean = flags.x != 0u;
  let hasFog = flags.w != 0u;
  let denseKm = vox_dense_km(cfg);
  let small = f32(denseKm > 0.0);
  let least = mix(vec3f(0.02, 0.05, 0.01), vec3f(0.5, 0.0, 0.5) * denseKm, small);
  var close = detail.x;
  var thin = detail.y;
  var creep = detail.z;
  var sample: CloudSample;
  // source: OURS, a small block ends on the ground, so its walk does too
  var dt = min(limitKm, (max(z, 0.0) + 1e-5) / max(-mv * small, 1e-12));
  var e = vec2f(0.0);
  var cl = false;
  var tx = 0.0;
  var grown = false;
  var c: array<f32, 24>;
  var wr = 0.0;

  if (z < topKm && flags.y != 0u) {
    let near = foot < swap;
    let plan = giverStepPlan(cfg, p, up, z, am, near);
    tx = plan.tx;
    // source: OURS, a step is as long as two or three pixels are wide, near the eye as far from it
    var fine = (0.006 + 2.4 * foot) * (1.0 + 0.35 * min(tc, 8.0)) / q;
    let side = max(min(0.10 + 0.012 * t, 0.6 * max(tx, 0.1)), fine);
    if (plan.inn < 1e8) {
      if (!plan.hard) {
        if (plan.deck) { fine = min(min(fine * 2.5, 0.12 / max(am, 0.06)), 0.8); }
        else if (thin > 0) { fine = min(0.12 + 1.5 * foot, 1.0); }
        else if (lean) { fine = min(fine * 2.2, 1.2); }
        else { fine = min(fine * 5.0, 3.0); }
      }
      let v = mix(plan.inn / 13.0 / am / q, max(denseKm, foot), small);
      let slow = min(max(0.6 * foot, 0.003) * (1.0 + 0.45 * min(tc, 12.0)) / q, fine);
      if (near) { dt = min(dt, min(v, select(fine, slow, close > 0))); }
      else { dt = min(dt, min(v, tx * 1.2)); }
      if (plan.misty) {
        dt = min(dt, max(max(plan.fogStride, 0.0008) / am, 0.3 * foot) / q);
        if (creep > 0) { dt = min(dt, max(0.9 * foot, 0.0015) * (1.0 + 0.5 * tc)); }
        dt = min(dt, (0.0015 + 0.022 * min(t, 1.2) + 1.2 * foot) * (1.0 + 0.3 * min(tc, 6.0)) / q);
      }
      var f: VolumeSkySample;
      for (var look = 0u; look < 2u; look++) {
        cloudSlant = select(0.0, am, cloudsWide);
        f = giverCloudExt(cfg, p + dLocal * (dt * mix(hz, 0.5, small)), foot, hasFog);
        cloudSlant = 0.0;
        sample.reads += 1u;
        if (look > 0u) { break; }
        let k = f.drops + f.ice;
        if (plan.misty) {
          if (k * dt > 0.003 && creep <= 0 && tc < 1.0 && dt > 1.2 * foot) {
            creep = 40;
            sample.refine = true;
          }
          creep -= 1;
        }
        let most = select(0.6 + 0.6 * tc, 0.32 + 0.45 * tc, plan.misty) / q;
        if (!near || k * dt <= most) { break; }
        dt = min(dt, max(most / k, 0.0012));
      }
      let ra = f.rain;
      wr = ra / max(f.drops + f.ice + ra, 1e-9);
      e = vec2f(f.drops + ra, f.ice);
      cl = e.x + e.y > 1e-5;
      grown = f.grown;
      c = f.c;
      if (!lean && near && !plan.hard && !plan.misty && cl && thin <= 0 && (e.x + e.y) * dt > 0.25 && dt > 0.05) {
        thin = 10;
        sample.refine = true;
      }
      thin -= 1;
      if (near && plan.hard && !plan.misty && cl && close <= 0 && (e.x + e.y) * dt > 0.05) {
        close = 8;
        sample.refine = true;
      }
      // source: OURS, only cloud that a fine step can tell from clear air is worth the slow ones
      if (cl && (e.x + e.y) * fine > 0.02) { close = 8; } else { close -= 1; }
    } else {
      let v = max(plan.gap * 0.92 / am, 0.03);
      dt = min(dt, max(min(v, select(tx * 1.5, side, near)), plan.clearLeap));
    }
    if (plan.way > 0.0 && plan.way < 1e8) {
      // source: OURS, a leap ends anywhere in the last third of its clear way, or neighbours would arrive together and draw rings on the cloud
      dt = min(dt, max(plan.way * (0.7 + 0.3 * hz), least.x));
    }
  } else if (z >= topKm && mv < 0.0) {
    dt = min(dt, max((z - topKm) / am, least.y) + least.z);
  }

  sample.lengthKm = dt;
  sample.detail = vec3i(close, thin, creep);
  if (cl) {
    sample.depth = (e.x + e.y) * dt;
    sample.ice = e.y / (e.x + e.y);
    sample.rain = wr;
    sample.tx = tx;
    sample.grown = grown;
    sample.c = c;
  }
  return sample;
}

fn cloudShade(cfg: u32, p: vec3f, sun: vec3f, foot: f32, jitter: f32, far: bool) -> f32 {
  let flags = giverFlags(cfg);
  let z = cl_height(cfg, p);
  var shade = giverHillLit(cfg, p);
  if (flags.z != 0u && z < cl_top(cfg)) {
    let ms = dot(cl_up(cfg, p), sun);
    var ss = -1.0;
    let farSky = giverFarSky(cfg, far);
    if (farSky) { ss = giverStarOverAt(cfg, p, z, ms); }
    // source: scatter.wgsl, a star so far under the horizon lights no cloud and no air among them
    if (ss < 0.0 && ms > -0.13) { ss = giverWalk(cfg, CloudWalk(p, sun, 0.3 + foot, select(6u, 3u, farSky), 0.5, jitter, 4u, WALK_SOFT)); }
    ss = max(ss, 0.0);
    shade *= 0.25 / (1.0 + 0.1 * ss) + 0.75 * exp(-0.5 * ss);
  }
  if (flags.w != 0u && z < 2.5) {
    let fq = giverFogStar(cfg, p, 0.05 + foot, 0.5);
    shade *= 0.25 / (1.0 + 0.1 * fq) + 0.75 * exp(-0.5 * fq);
  }
  return shade;
}
