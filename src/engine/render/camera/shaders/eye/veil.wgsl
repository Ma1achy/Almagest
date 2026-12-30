struct VeilPass {
  size: vec4u,
  view: vec4f,
  skin_through: vec4f,
  skin_back: vec4f,
  skin_loss: vec4f,
  mean_light: vec4f,
  glare: vec4f,
  hair_dark: vec4f,
  hair_red: vec4f,
  sources: array<vec4f, 18>,
}

@group(0) @binding(0) var<uniform> veil: VeilPass;
@group(0) @binding(1) var<storage, read> anatomy: array<vec4f>;
@group(0) @binding(2) var<storage, read> lit_in: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> veil_out: array<vec4f>;

// #import anatomy.wgsl
// #import lid.wgsl
// #import noise.wgsl

const PI = 3.14159265;

// source: Fresnel equations averaged over both polarisations, Schlick (1994)
fn mirror(cosine: f32) -> f32 {
  let f0 = 0.0465;
  return f0 + (1.0 - f0) * pow(1.0 - clamp(cosine, 0.0, 1.0), 5.0);
}

fn bell(x: f32, wide: f32) -> f32 {
  return exp(-0.5 * x * x / (wide * wide)) / (wide * 2.5066283);
}

// source: Marschner et al. (2003), light scattering from human hair: surface lobe (tilt 6, width 8 degrees) and straight lobe (tilt 3, width 4 degrees); pigment through one fibre after d'Eon et al. (2011)
@compute @workgroup_size(64)
fn light_lashes(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= lash_count()) { return; }
  let lash = lash_of(gid.x);
  let away = -normalize(lash.at);
  let up_out = asin(clamp(dot(lash.along, away), -1.0, 1.0));
  let flat_out = normalize(away - lash.along * dot(lash.along, away));
  let loss = veil.hair_dark.w * veil.hair_dark.rgb + veil.hair_red.w * veil.hair_red.rgb;
  var light = (0.06 + 0.25 * exp(-2.0 * loss)) * veil.mean_light.rgb;
  for (var i = 0u; i < veil.size.w; i++) {
    let from_light = veil.sources[i * 3u].xyz;
    let strength = veil.sources[i * 3u + 1u].rgb;
    let up_in = asin(clamp(dot(lash.along, from_light), -1.0, 1.0));
    let flat_in = normalize(from_light - lash.along * dot(lash.along, from_light));
    let turn = acos(clamp(dot(flat_in, flat_out), -1.0, 1.0));
    let half_tilt = 0.5 * (up_in - up_out);
    let spread = max(cos(half_tilt) * cos(half_tilt), 0.05);
    let surface = bell(up_in + up_out - 0.105, 0.14) * 0.25 * cos(0.5 * turn) * mirror(cos(half_tilt) * cos(0.5 * turn));
    let straight = bell(up_in + up_out + 0.052, 0.07) * bell(turn - PI, 0.32);
    let kept = pow(1.0 - mirror(0.8), 2.0) * exp(-2.0 * loss / max(cos(up_out), 0.3));
    light += strength * max(cos(up_in), 0.0) * (surface + straight * kept) / spread;
  }
  veil_out[gid.x] = vec4f(light, 0.0);
}

fn slope_of(cell: vec2u) -> vec2f {
  let at = (vec2f(cell) / vec2f(veil.size.xy - 1u) - 0.5) * veil.view.xy;
  return vec2f(at.x, -at.y);
}

const ACROSS = 9u;

fn share_toward(slope: vec2f) -> f32 {
  let reach = 1.2 * pupil_radius();
  var all = 0.0;
  var open = 0.0;
  for (var k = 0u; k < 25u; k++) {
    let p = ((vec2f(f32(k % 5u), f32(k / 5u)) + 0.5) * 0.4 - 1.0) * reach;
    let pupil = pupil_opening(p, 0.4 * reach);
    var clear = pupil;
    for (var i = 0u; i < lid_count(); i++) { clear *= 1.0 - lid_shade(lid_of(i), p, slope, 0.35); }
    all += pupil;
    open += clear;
  }
  return open / max(all, 1e-6);
}

@compute @workgroup_size(8, 8)
fn veil_over_view(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= veil.size.x || gid.y >= veil.size.y) { return; }
  let slope = slope_of(gid.xy);
  let radius = pupil_radius();
  let reach = 1.2 * radius;
  var all = 0.0;
  var open = 0.0;
  var shaded = vec3f(0.0);
  var glow = vec3f(0.0);
  for (var k = 0u; k < ACROSS * ACROSS; k++) {
    let p = ((vec2f(f32(k % ACROSS), f32(k / ACROSS)) + 0.5) / f32(ACROSS) * 2.0 - 1.0) * reach;
    let pupil = pupil_opening(p, 2.4 * reach / f32(ACROSS));
    if (pupil <= 0.0) { continue; }
    all += pupil;
    var clear = vec3f(pupil);
    var bare = pupil;
    for (var i = 0u; i < lid_count(); i++) {
      let lid = lid_of(i);
      let gap = lid_gap(lid, p, slope);
      let shade = 1.0 - edge(gap.x, 0.35) * edge(gap.y, 0.35);
      if (shade <= 0.0) { continue; }
      let height = margin_of(lid, gap.z).y;
      let place = vec3f(p + slope * height, height + anatomy[4].x);
      let normal = place / length(place);
      var through = veil.mean_light.rgb;
      for (var s = 0u; s < veil.size.w; s++) {
        through += veil.sources[s * 3u + 1u].rgb * max(dot(normal, veil.sources[s * 3u].xyz), 0.0) / PI;
      }
      let rim = clamp(1.0 - edge(gap.x, 0.35), 0.0, 1.0);
      let above = along_lid(lid, p + slope * height).y - margin_of(lid, gap.z).x;
      let own = through * light_through(lid, gap.z, above, veil.skin_through.rgb, veil.skin_loss.rgb) + 0.5 * (1.0 - rim) * veil.mean_light.rgb * veil.skin_back.rgb;
      glow += clear * shade * own * (1.0 - lid.passes);
      clear *= mix(vec3f(1.0), lid.passes, shade);
      bare *= 1.0 - shade;
    }
    shaded += clear;
    open += bare;
  }
  let area = max(all * pow(2.0 * reach / f32(ACROSS), 2.0), 1e-6);
  var stopped = 0.0;
  var lashes = vec3f(0.0);
  if (open > 0.0) {
    for (var i = 0u; i < lash_count(); i++) {
      let lash = lash_of(i);
      let p = lash.at.xy - slope * lash.at.z;
      if (dot(p, p) > 1.7 * radius * radius) { continue; }
      var seen = pupil_opening(p, 0.3);
      if (seen <= 0.0) { continue; }
      for (var j = 0u; j < lid_count(); j++) {
        if (j != lash.lid) { seen *= 1.0 - lid_shade(lid_of(j), p, slope, 0.35); }
      }
      let run = lash.along.xy - slope * lash.along.z;
      let part = seen * 2.0 * lash.radius * lash.span * length(run) / area;
      stopped += part;
      lashes += part * lit_in[i].rgb;
    }
  }
  let share = open / max(all, 1e-6);
  let left = select(1.0, exp(-stopped / max(share, 0.02)), share > 0.0);
  let clear = shaded / max(all, 1e-6) * left;
  var light = glow / max(all, 1e-6) * left + lashes * (1.0 - exp(-stopped)) / max(stopped, 1e-6) * select(0.0, 1.0, stopped > 0.0);
  let here = normalize(vec3f(slope, 1.0));
  for (var s = 0u; s < veil.size.w; s++) {
    let from_light = veil.sources[s * 3u].xyz;
    if (from_light.z < 0.05) { continue; }
    let apart = length(slope - from_light.xy / from_light.z) / veil.view.z;
    let beyond = select(1.0, smoothstep(0.8, 1.0, apart), veil.sources[s * 3u + 2u].x > 0.5);
    if (beyond <= 0.0) { continue; }
    let deg = clamp(acos(clamp(dot(here, from_light), -1.0, 1.0)) * 57.2957795, 0.3, 100.0);
    let base = veil.glare.x / (deg * deg * deg) + veil.glare.y / (deg * deg) + veil.glare.z / deg + veil.glare.w;
    light += veil.sources[s * 3u + 1u].rgb * base * beyond * share_toward(from_light.xy / from_light.z);
  }
  let at = gid.y * veil.size.x + gid.x;
  veil_out[at] = vec4f(clear, stopped);
  veil_out[veil.size.x * veil.size.y + at] = vec4f(light, share);
}
