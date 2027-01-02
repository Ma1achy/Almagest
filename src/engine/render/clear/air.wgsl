// #import ./optics.wgsl

struct ClrVeilEval {
  added: vec3f,
  trans: vec3f,
}

// source: ocean-2/planet-ocean/src/sky.rs Sky::color() bilinear dome lookup.
fn clr_sky_dome_rgba(dir: vec3f) -> vec4f {
  let off = clr_sky_dome_off();
  let h0 = prim_data[off];
  let w = bitcast<u32>(h0.x);
  let h = bitcast<u32>(h0.y);
  let east = prim_data[off + 1u].xyz;
  let north = prim_data[off + 2u].xyz;
  let up = prim_data[off + 3u].xyz;
  let dx = dot(dir, east);
  let dy = dot(dir, north);
  let dz = dot(dir, up);
  let hz = length(vec2f(dx, dy));
  let el = atan2(max(0.004, dz), hz);
  let vCoord = sqrt(clamp(el / (0.5 * CLR_PI), 0.0, 1.0));
  var azFrac = atan2(dy, dx) / (2.0 * CLR_PI);
  if (azFrac < 0.0) { azFrac += 1.0; }
  let fw = f32(w);
  let fh = f32(h);
  let px = azFrac * fw - 0.5;
  let py = clamp(vCoord * fh - 0.5, 0.0, fh - 1.001);
  let ix = i32(floor(px));
  let iy = u32(floor(py));
  let fx = px - f32(ix);
  let fy = py - f32(iy);
  let wi = i32(w);
  let i0 = u32(((ix % wi) + wi) % wi);
  let i1 = (i0 + 1u) % w;
  let j0 = iy;
  let j1 = min(h - 1u, iy + 1u);
  let base = off + 10u;
  let c00 = prim_data[base + j0 * w + i0];
  let c10 = prim_data[base + j0 * w + i1];
  let c01 = prim_data[base + j1 * w + i0];
  let c11 = prim_data[base + j1 * w + i1];
  return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
}

fn clr_sky_dome_eval(dir: vec3f) -> vec3f {
  let off = clr_sky_dome_off();
  let up = prim_data[off + 3u].xyz;
  let floorCol = prim_data[off + 8u].xyz;
  let elev = dot(dir, up);
  let raw = clr_sky_dome_rgba(dir);
  var col = raw.xyz;
  if (elev < 0.0) {
    col = floorCol;
    return col;
  }
  return col;
}

// source: Beer extinction integrated over a plane-parallel exponential atmosphere.
fn clr_air_column(eyeM: f32, endM: f32, lengthM: f32, scaleM: f32) -> f32 {
  let rate = abs(endM - eyeM) / (scaleM * lengthM);
  return exp(-min(eyeM, endM) / scaleM) * clr_eff_len(rate, lengthM);
}

fn clr_aerial_veil(dir: vec3f, distM: f32) -> ClrVeilEval {
  let off = clr_sky_dome_off();
  if (off == 0u || prim_data[off + 1u].w < 0.5 || distM <= 0.0) {
    return ClrVeilEval(vec3f(0.0), vec3f(1.0));
  }
  let eyeM = max(0.0, prim_data[off].w);
  let endM = max(0.0, eyeM + distM * dot(dir, prim_data[off + 3u].xyz));
  let rayleigh = prim_data[off + 6u];
  let mie = prim_data[off + 9u];
  let opticalDepth = rayleigh.xyz * clr_air_column(eyeM, endM, distM, rayleigh.w)
    + mie.xyz * clr_air_column(eyeM, endM, distM, mie.w);
  let tr = exp(-opticalDepth);
  return ClrVeilEval(clr_sky_dome_rgba(dir).xyz * (vec3f(1.0) - tr), tr);
}

fn clr_sky_eval(dir: vec3f) -> vec3f {
  if (clr_sky_dome_off() != 0u) { return clr_sky_dome_eval(dir); }
  if (clear_cfg.hasSky == 0u) { return vec3f(0.0); }
  let sOff = clr_sky_off();
  let up = prim_data[sOff].xyz;
  return select(prim_data[sOff + 3u].xyz, prim_data[sOff + 1u].xyz, dot(up, dir) >= 0.0);
}

struct ClrSun {
  dir: vec3f,
  radius: f32,
  flux: vec3f,
}

fn clr_sun() -> ClrSun {
  let off = clr_sky_dome_off();
  if (off != 0u) {
    let sun = prim_data[off + 4u].xyz;
    let flux = prim_data[off + 5u].xyz * clr_sky_dome_rgba(sun).w;
    if (dot(sun, prim_data[off + 3u].xyz) > 0.0) { return ClrSun(sun, prim_data[off].z, flux); }
  } else if (clear_cfg.hasSky != 0u) {
    let base = clr_sky_off();
    let radius = prim_data[base].w;
    let sun = prim_data[base + 4u].xyz;
    if (dot(sun, prim_data[base].xyz) > 0.0) {
      return ClrSun(sun, radius, prim_data[base + 5u].xyz * (CLR_PI * sin(radius) * sin(radius)));
    }
  }
  return ClrSun(vec3f(0.0), 0.0, vec3f(0.0));
}

fn clr_disc_radiance(dir: vec3f) -> vec3f {
  let sun = clr_sun();
  if (sun.radius > 0.0 && dot(dir, sun.dir) >= cos(sun.radius)) {
    return sun.flux / (CLR_PI * sin(sun.radius) * sin(sun.radius));
  }
  return vec3f(0.0);
}

fn clr_up() -> vec3f {
  if (clr_sky_dome_off() != 0u) { return prim_data[clr_sky_dome_off() + 3u].xyz; }
  if (clear_cfg.hasSky != 0u) { return prim_data[clr_sky_off()].xyz; }
  return vec3f(0.0, -1.0, 0.0);
}
