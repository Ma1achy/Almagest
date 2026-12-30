// #import ./march.wgsl

@group(0) @binding(0) var<uniform> gal_escape: vec4u;
@group(0) @binding(1) var<storage, read_write> volume_store: array<vec4f>;

struct VolumePart {
  light: vec3f,
  transmission: vec3f,
  samples: u32,
}

const GAL_ESCAPE_HANDS: u32 = 64u;
const GAL_ESCAPE_GROUPS: u32 = 2u;
const GAL_ESCAPE_AWAY: f32 = 20.0;
const GAL_ESCAPE_PIXEL: f32 = 0.003;
const GAL_ESCAPE_WIDE: f32 = 0.7;

struct GalEscaped {
  seen: vec3f,
  given: vec3f,
}

// source: Roberts (2018), an even spread of draws in three dimensions.
fn galEscapeDraw(n: u32) -> vec3f {
  return fract(0.5 + f32(n) * vec3f(0.8191725134, 0.6710436067, 0.5497004779));
}

fn galEscapeRay(n: u32) -> GalEscaped {
  let none = GalEscaped(vec3f(0.0), vec3f(0.0));
  let u = galEscapeDraw(n);
  let up = max(u.x, 0.01);
  let across = sqrt(max(0.0, 1.0 - up * up));
  let turn = GAL_TWO_PI * u.y;
  let r = -GAL_ESCAPE_WIDE * log(max(u.z, 1e-5));
  let d = -vec3f(across * 0.8, across * 0.6, up);
  let o = r * vec3f(cos(turn), sin(turn), 0.0) - GAL_ESCAPE_AWAY * d;
  let weight = up * r * exp(r / GAL_ESCAPE_WIDE);
  let place = galHead(gal_escape.x, GALAXY_HEAD_PLACE);
  let half = vec3f(place.x, place.x, place.y);
  let near = (-half * sign(d) - o) / d;
  let far = (half * sign(d) - o) / d;
  let begin = max(near.x, max(near.y, near.z));
  let stop = min(far.x, min(far.y, far.z));
  if (stop <= begin) { return none; }
  galOpen(0u, gal_escape.x, gal_escape.y, gal_escape.z, o, d, begin, stop, GAL_ESCAPE_PIXEL, 0.5);
  gal_rays[0].measures = true;
  let seen = galGo(0u, 1e30, true).light;
  return GalEscaped(weight * seen, weight * gal_rays[0].bare);
}

fn galEscapeKeep(hand: u32, all: GalEscaped) {
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * hand] = vec4f(all.seen, 0.0);
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * hand + 1u] = vec4f(all.given, 0.0);
}

var<workgroup> gal_escaped: array<GalEscaped, 64>;

@compute @workgroup_size(64) fn galaxyEscape(@builtin(local_invocation_index) k: u32, @builtin(workgroup_id) group: vec3u) {
  let hand = gal_escape.w * GAL_ESCAPE_GROUPS + group.x;
  gal_escaped[k] = galEscapeRay(64u * hand + k);
  workgroupBarrier();
  if (k == 0u) {
    var all = GalEscaped(vec3f(0.0), vec3f(0.0));
    for (var i = 0u; i < 64u; i++) {
      all.seen += gal_escaped[i].seen;
      all.given += gal_escaped[i].given;
    }
    galEscapeKeep(hand, all);
  }
}

fn galEscapeSum() {
  var seen = vec3f(0.0);
  var given = vec3f(0.0);
  for (var i = 0u; i < GAL_ESCAPE_HANDS; i++) {
    seen += volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * i].xyz;
    given += volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * i + 1u].xyz;
  }
  volume_store[gal_escape.y + GALAXY_COLOUR_MEASURED] = vec4f(select(vec3f(1.0), clamp(seen / given, vec3f(0.02), vec3f(1.5)), given > vec3f(0.0)), 1.0);
}

@compute @workgroup_size(1) fn galaxyEscapeSum() {
  galEscapeSum();
}

// source: OURS, an even way from the share that is shown to the one that was measured, in as many frames as are left.
@compute @workgroup_size(1) fn galaxyEscapeBlend() {
  let shown = volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE];
  let measured = volume_store[gal_escape.y + GALAXY_COLOUR_MEASURED];
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE] = vec4f(mix(shown.xyz, measured.xyz, 1.0 / f32(gal_escape.w)), select(0.0, 1.0, gal_escape.w == 1u));
}
