struct WaterTurns { molecular: vec3f, particles: vec3f }

// source: Morel 1974, light turned by the molecules of water
fn water_turn_molecules(cosine: f32) -> f32 { return 0.06225 * (1.0 + 0.835 * cosine * cosine); }

// source: Petzold 1972 over the root of the angle, WATER_PHASE from spectral-water.ts; what turns by less than WATER_PHASE_CUT stays with the ray
fn water_turn_particles(cosine: f32) -> f32 {
  let at = sqrt(acos(clamp(cosine, -1.0, 1.0)) / CLR_PI) * f32(WATER_PHASES - 1u);
  let low = min(u32(at), WATER_PHASES - 2u);
  return mix(WATER_PHASE[low], WATER_PHASE[low + 1u], at - f32(low));
}

// source: OURS, the mean of carbonate sand, 0.4 to 0.6, and living reef, 0.1 to 0.2 (Hochberg and others 2003); the water knows no more of its bed
const WATER_BED = 0.3;
// source: the mean way of diffuse light up from an even floor, 1 over its mean cosine of 0.77 in the solved layers of underwater/planet-ocean/src/dive/field.rs
const WATER_DIFFUSE_WAY = 1.3;

// source: OURS, light turned a second time and more, fitted to the same solved layers over the share of light turned to light lost
const WATER_TURNED_AGAIN = 0.25;

struct WaterShone { sun: vec3f, even: vec3f, total: vec3f, downCos: f32 }
fn water_shone(w: WaterAt, iceTransmission: f32) -> WaterShone {
  let high = max(dot(w.up, w.sun), 0.0);
  let sun = water_leads(w) * w.beam * high * (1.0 - fresnel(high, w.ior));
  let even = water_leads(w) * 0.94 * w.sky + water_ice_light(w, iceTransmission);
  return WaterShone(sun, even, sun + even, water_below_cos(high, w.ior));
}

// source: first turn of the sun with its angle, the even light over and under a place by the half of the sphere it fills; checked against 384 solved directions in underwater/planet-ocean/src/dive/field.rs. Per metre and steradian, against the light left at that depth.
fn water_source(w: WaterAt, turns: WaterTurns, shone: WaterShone, ray: vec3f, depthM: f32, focus: f32) -> vec3f {
  let toSun = -refract(-w.sun, w.up, 1.0 / w.ior);
  let cosine = dot(ray, toSun);
  let first = shone.sun * (focus / shone.downCos) * (turns.molecular * water_turn_molecules(cosine) + turns.particles * water_turn_particles(cosine));
  let up = dot(ray, w.up);
  let window = mix(0.03, 0.97, smoothstep(-0.2, 0.9, up));
  let under = mix(0.97, 0.03, smoothstep(-0.5, 0.5, up));
  let wide = turns.particles * (1.0 - WATER_PHASE_CUT);
  let here = water_loss_depth(w.loss, depthM / shone.downCos);
  let below = exp(here - water_loss_depth(w.loss, w.depthM / shone.downCos + WATER_DIFFUSE_WAY * max(0.0, w.depthM - depthM)));
  let floorLight = shone.total * WATER_BED * below;
  let again = 1.0 + WATER_TURNED_AGAIN * (turns.molecular + wide) / max(w.loss.mean, vec3f(1e-6));
  return again * (first + (shone.even * (0.5 * turns.molecular + wide * window) + floorLight * (0.5 * turns.molecular + wide * under)) / CLR_PI);
}

// source: Beer and Lambert over the way of the sun down to a place and the way of the eye to it, for each metre of the eye's
fn water_way(w: WaterAt, shone: WaterShone, ray: vec3f) -> f32 { return max(1.0 - dot(ray, w.up) / shone.downCos, 0.05 / shone.downCos); }

// source: underwater/planet-ocean/src/dive/trace.rs from_below, the water and the bed seen in the mirror of the surface
fn water_mirrored(w: WaterAt, turns: WaterTurns, shone: WaterShone, eye: vec3f) -> vec3f {
  var ray = 2.0 * dot(eye, w.normal) * w.normal - eye;
  ray = normalize(ray - w.up * max(0.0, dot(ray, w.up) + 0.02));
  let lengthM = w.depthM / max(-dot(ray, w.up), 0.02);
  let way = water_way(w, shone, ray);
  let seenM = min(lengthM, 1.0 / max(dot(w.loss.mean, vec3f(1.0 / 3.0)) * way, 1e-6));
  let source = water_source(w, turns, shone, ray, 0.5 * seenM * -dot(ray, w.up), 1.0);
  let part = water_column(w.loss, source / (max(w.loss.returned, vec3f(1e-6)) * way), 0.0, lengthM * way);
  return part.light + shone.total * (WATER_BED / CLR_PI) * exp(-water_loss_depth(w.loss, w.depthM / shone.downCos + lengthM));
}
