// #import ../../../../core/math/numbers.wgsl
// #import ../../clear/glitter.wgsl
// #import ../../clear/attenuation.wgsl
// source: ours, the losses of one cone's wavelengths as a gamma distribution above the least of them; `returned` is the same weighed by the light sent back
struct WaterLoss {
  least: vec3f,
  mean: vec3f,
  variance: vec3f,
  returned: vec3f,
  returnedVariance: vec3f,
}
fn water_even_loss(perM: vec3f) -> WaterLoss { return WaterLoss(perM, perM, vec3f(0.0), perM, vec3f(0.0)); }

fn water_loss(mean: vec4f, spread: vec4f, returned: vec4f, returnedSpread: vec4f) -> WaterLoss {
  return WaterLoss(vec3f(spread.w, returned.w, returnedSpread.w), mean.xyz, spread.xyz, returned.xyz, returnedSpread.xyz);
}

struct WaterAt {
  up: vec3f, depthM: f32,
  normal: vec3f, spread: f32,
  sun: vec3f, ior: f32,
  beam: vec3f, foam: f32,
  sky: vec3f, fresh: f32,
  loss: WaterLoss, ice: f32,
  deep: vec3f, coast: f32,
  wet: f32, mirrors: f32,
}
struct WaterSeen { light: vec3f, lets: vec3f }
// source: IAU 2015 nominal solar radius over one astronomical unit
const SUN_DISC_RAD = 0.00465;

// #import ../foam/froth.wgsl
// source: cloud/ocean-2 render.rs floe, snow not yet wetted blue: 0.86, 0.87, 0.885 in linear RGB, through core/physics/light/colour/crossing.ts in the eye's three cones
fn water_floe(w: WaterAt) -> vec3f {
  let albedo = vec3f(0.86648, 0.86856, 0.88332);
  let mu = max(dot(w.normal, w.sun), 0.0);
  let nz = dot(w.normal, w.up);
  return albedo / CLR_PI * (w.beam * mu + w.sky * (0.5 + 0.5 * nz) + 0.3 * albedo * w.sky * (1.0 - nz));
}
// source: living/sea/light.wgsl, diffuse sky transmission in the old ocean.
fn water_below_beam(w: WaterAt, focus: f32) -> vec3f {
  let high = max(dot(w.up, w.sun), 0.0);
  return w.beam * high * (1.0 - fresnel(high, w.ior)) * focus + 0.94 * w.sky;
}

// source: makers/land/waters/sea/ice.ts, total transmission is open leads plus diffuse light through ice.
fn water_leads(w: WaterAt) -> f32 { return 1.0 - clamp(w.ice, 0.0, 1.0); }

fn water_ice_light(w: WaterAt, iceTransmission: f32) -> vec3f {
  return max(0.0, iceTransmission - water_leads(w)) * (w.sky + w.beam * max(dot(w.up, w.sun), 0.0));
}

fn water_down(w: WaterAt, iceTransmission: f32, focus: f32) -> vec3f {
  return water_leads(w) * water_below_beam(w, focus) + water_ice_light(w, iceTransmission);
}

// source: cloud/ocean-2 render.rs wet, bubbles under the surface light the water and hide what lies below
fn water_bubbles(bubbles: vec4f, down: vec3f) -> WaterSeen { return WaterSeen(1.03 * bubbles.xyz * down / CLR_PI, vec3f(bubbles.w)); }

fn water_below_cos(c: f32, ior: f32) -> f32 { return sqrt(max(1.0 - (1.0 - c * c) / (ior * ior), 0.05)); }

// source: the Laplace transform of a gamma distribution, the mean of exp(-k L) over k; the colours a water takes soon are gone first and the way on is clearer.
fn water_depth(least: vec3f, mean: vec3f, variance: vec3f, distanceM: f32) -> vec3f {
  let over = max(mean - least, vec3f(0.0));
  let grown = variance / max(over, vec3f(1e-12)) * distanceM;
  let slowed = select(log_one_plus3(grown) / max(grown, vec3f(1e-3)), 1.0 - 0.5 * grown, grown < vec3f(1e-3));
  return (least + over * slowed) * distanceM;
}

fn water_loss_depth(loss: WaterLoss, distanceM: f32) -> vec3f { return water_depth(loss.least, loss.mean, loss.variance, distanceM); }

// source: homogeneous solution of the radiative transfer equation with source function equilibrium, between two places of one way through the water.
fn water_column(loss: WaterLoss, equilibrium: vec3f, beginM: f32, distanceM: f32) -> WaterSeen {
  let endM = beginM + distanceM;
  let before = water_loss_depth(loss, beginM);
  let returnedBefore = water_depth(loss.least, loss.returned, loss.returnedVariance, beginM);
  let returned = max(vec3f(0.0), water_depth(loss.least, loss.returned, loss.returnedVariance, endM) - returnedBefore);
  return WaterSeen(equilibrium * exp(before - returnedBefore) * returned * clr_eff_vec(returned, 1.0),
    exp(min(vec3f(0.0), before - water_loss_depth(loss, endM))));
}

fn water_join(front: WaterSeen, behind: WaterSeen) -> WaterSeen {
  return WaterSeen(front.light + front.lets * behind.light, front.lets * behind.lets);
}

struct WaterMirror { ray: vec3f, left: f32, back: f32, sent: f32 }

// source: cloud/ocean-2 render.rs (water), three slopes for those too fine for the pixel, each as large as the eye sees it; what would mirror from under the horizon is another wave, dimmer than the sky it mirrors in turn
fn water_mirror_of(w: WaterAt, eye: vec3f) -> WaterMirror {
  let away = normalize(w.up * dot(eye, w.up) - eye + 1e-6 * w.normal);
  let rms = sqrt(0.5 * max(w.spread, 0.0));
  var ray = vec3f(0.0);
  var left = 0.0;
  var back = 0.0;
  var seen = 0.0;
  for (var q = -1; q <= 1; q++) {
    if (rms < 0.004 && q != 0) { continue; }
    let facet = normalize(w.normal - 1.732 * f32(q) * rms * away);
    let facing = dot(eye, facet);
    if (facing <= 0.001) { continue; }
    let share = (1.0 + 3.0 * f32(q == 0)) / 6.0 * facing / max(dot(facet, w.up), 0.05);
    let sent = share * fresnel(facing, w.ior);
    let straight = 2.0 * facing * facet - eye;
    let high = dot(straight, w.up);
    ray += sent * normalize(straight + w.up * (2.3 * max(0.03 - high, 0.0)));
    left += sent * (1.0 - 0.62 * (1.0 - smoothstep(-0.30, 0.03, high)));
    back += sent;
    seen += share;
  }
  if (back <= 0.0) { return WaterMirror(w.up, 1.0, 1.0, 1.0); }
  return WaterMirror(normalize(ray), left / back, back / seen, back);
}

// source: OURS, a tilt drawn by lot from the slopes that are too fine for the pixel, which spread evenly to all sides, and the ray that it throws back. `share` is its light against that of the mean mirror, so that the rays of a pixel have the mirror of all its waves as their mean
struct WaterThrown { ray: vec3f, share: f32 }
fn water_thrown(w: WaterAt, eye: vec3f, lot: vec2f) -> WaterThrown {
  let mean = water_mirror_of(w, eye);
  let rms = sqrt(0.5 * max(w.spread, 0.0));
  if (rms < 0.004) { return WaterThrown(mean.ray, 1.0); }
  let away = normalize(w.up * dot(eye, w.up) - eye + 1e-6 * w.normal);
  let tilt = rms * normal_radius(1.0 - 0.9999 * lot.x);
  let facet = normalize(w.normal - tilt * (cos(2.0 * CLR_PI * lot.y) * away + sin(2.0 * CLR_PI * lot.y) * cross(w.up, away)));
  let facing = dot(eye, facet);
  if (facing <= 0.001) { return WaterThrown(mean.ray, 0.0); }
  let straight = 2.0 * facing * facet - eye;
  let high = dot(straight, w.up);
  let sent = facing / max(dot(facet, w.up), 0.05) * fresnel(facing, w.ior) * (1.0 - 0.62 * (1.0 - smoothstep(-0.30, 0.03, high)));
  // source: OURS, a single ray shines no more than four times the mean
  return WaterThrown(normalize(straight + w.up * (2.3 * max(0.03 - high, 0.0))), min(sent / max(mean.sent * mean.left, 1e-6), 4.0));
}

// source: Snell law in vector form. Zero direction denotes total internal reflection.
fn water_sky_ray(w: WaterAt, eye: vec3f, below: bool) -> vec3f {
  let c = dot(eye, w.normal);
  if (!below) { return water_mirror_of(w, eye).ray; }
  let root = 1.0 - w.ior * w.ior * (1.0 - c * c);
  if (root <= 0.0) { return vec3f(0.0); }
  return (w.ior * c + sqrt(root)) * w.normal - w.ior * eye;
}

fn water_glitter(w: WaterAt, eye: vec3f, radiusRad: f32, below: bool) -> vec3f {
  if (dot(w.sun, w.up) <= 0.0 || all(w.beam == vec3f(0.0))) { return vec3f(0.0); }
  let wet = f32(below);
  let n = w.normal * (1.0 - 2.0 * wet);
  let incident = mix(1.0, w.ior, wet);
  let other = mix(w.ior, 1.0, wet);
  if (w.spread > 0.0) {
    return w.beam * clr_disc_response(eye, w.sun, n, w.spread, radiusRad, incident, other, below, 16u);
  }
  let ray = water_sky_ray(w, eye, below);
  if (radiusRad <= 0.0 || dot(ray, w.sun) < cos(radiusRad)) { return vec3f(0.0); }
  let back = fresnel(dot(n, eye), other / incident);
  let share = select(back, (1.0 - back) * incident * incident, below);
  return w.beam * share / (CLR_PI * sin(radiusRad) * sin(radiusRad));
}

// source: OURS, ESTIMATE, foam under a lip is lit by the water it hangs over, which sends up its own light and in the surf a third of what falls on it, green after a metre and a half of way
fn water_from_below(w: WaterAt) -> vec3f {
  return (w.beam * max(dot(w.up, w.sun), 0.0) + w.sky) * (w.deep + 0.35 * w.coast * exp(-water_loss_depth(w.loss, 1.5)));
}
fn water_entry(w: WaterAt, eye: vec3f, reflectedSky: vec3f, radiusRad: f32, lace: vec2f) -> WaterSeen {
  let mirrored = water_mirror_of(w, eye);
  let back = mirrored.back;
  let cover = clamp(lace.x, 0.0, 1.0);
  let ice = clamp(w.ice, 0.0, 1.0);
  let mirror = w.mirrors * (back * mirrored.left * reflectedSky + water_glitter(w, eye, radiusRad, false));
  // source: a face that leans by an angle sees (1 + cos) / 2 of the sky
  let foam = Froth(w.foam, w.fresh, 0.0, w.coast);
  let light = mix(mix(mirror, froth_light(foam, lace.y, dot(w.normal, w.sun), dot(w.up, w.sun), w.beam, w.sky * (0.5 + 0.5 * dot(w.normal, w.up)) + water_from_below(w) * (0.5 - 0.5 * dot(w.normal, w.up))), cover), water_floe(w), ice);
  return WaterSeen(light, vec3f((1.0 - w.mirrors * back) * (1.0 - cover) * (1.0 - ice)));
}

// source: Lekner and Dorf 1988, why some things are darker when wet: light that a wet ground sends up is spread by the ratio of the indices squared, and what the surface turns back, 0.47 of it for water, comes to the ground again
fn water_wet_ground(w: WaterAt, sent: vec3f) -> vec3f {
  let given = w.beam * max(dot(w.up, w.sun), 0.0) + w.sky;
  let albedo = clamp(CLR_PI * sent / max(given, vec3f(1e-30)), vec3f(0.0), vec3f(1.0));
  return mix(vec3f(1.0), 1.0 / (w.ior * w.ior * (1.0 - 0.47 * albedo)), w.wet);
}

// source: coast/draw.rs standing, a lip or a crest of water between the eye and the light: the sky and the star behind it through its thickness, and what its own water and bubbles send on
fn water_lip(w: WaterAt, eye: vec3f, thickM: f32, waveM: f32, plume: f32) -> vec3f {
  let ray = refract(-eye, w.normal, 1.0 / w.ior);
  let aside = 1.0 - dot(ray, w.sun);
  let lets = exp(-water_loss_depth(w.loss, 1.15 * thickM));
  let behind = 0.35 * w.sky / CLR_PI + w.beam * 0.5 * exp(-aside / 0.10) / (2.0 * CLR_PI * 0.10);
  // source: OURS, light that shines out of a sheet has come a long way inside it, about as far as its wave is high, so the sheet has the colour of its water however thin it is
  let along = exp(-water_loss_depth(w.loss, 1.15 * thickM + 1.2 * waveM));
  let own = (w.beam * (0.05 + 0.32 * exp(-aside / 0.35)) + 0.12 * w.sky) * (w.deep + 0.10 + 0.5 * plume) * along;
  return behind * exp(-1.5 * plume * thickM) * lets + own;
}

// source: the part of the sky over the water that water_window lets down
fn water_window_share(w: WaterAt, eye: vec3f) -> vec3f {
  let back = fresnel(abs(dot(w.normal, eye)), 1.0 / w.ior);
  return vec3f(water_leads(w) * (1.0 - clamp(w.foam, 0.0, 1.0) * 0.5) * (1.0 - back) * w.ior * w.ior);
}

fn water_window(w: WaterAt, eye: vec3f, sky: vec3f, radiusRad: f32, iceTransmission: f32) -> vec3f {
  let back = fresnel(abs(dot(w.normal, eye)), 1.0 / w.ior);
  let inside = w.deep * water_below_beam(w, 1.0) / CLR_PI;
  let window = (1.0 - back) * w.ior * w.ior * sky + water_glitter(w, eye, radiusRad, true);
  // source: area average of lead radiance and Lambertian flux through the ice from the waters face.
  let lit = mix(back * inside + window, inside, clamp(w.foam, 0.0, 1.0) * 0.5);
  return water_leads(w) * lit + water_ice_light(w, iceTransmission) / CLR_PI;
}

fn water_above(w: WaterAt, toEye: vec3f) -> WaterSeen {
  let downCos = water_below_cos(max(dot(w.up, w.sun), 0.05), w.ior);
  let outCos = water_below_cos(max(dot(w.up, toEye), 0.05), w.ior);
  let pathM = w.depthM * (1.0 / downCos + 1.0 / outCos);
  // source: makers/land/waters/light/optics.ts deepReflectanceLms, whose 0.52 is already the way out through the surface
  let body = w.deep * water_below_beam(w, 1.0) / CLR_PI;
  return water_join(water_entry(w, toEye, w.sky / CLR_PI, SUN_DISC_RAD, vec2f(w.foam, 0.0)), water_column(w.loss, body, 0.0, pathM));
}

fn water_under(w: WaterAt, toEye: vec3f, eyeM: f32) -> WaterSeen {
  let light = water_window(w, toEye, w.sky / CLR_PI, SUN_DISC_RAD, 1.0 - clamp(w.ice, 0.0, 1.0));
  let inside = w.deep * water_below_beam(w, 1.0) / CLR_PI;
  return water_join(water_column(w.loss, inside, 0.0, eyeM), WaterSeen(light, vec3f(0.0)));
}
