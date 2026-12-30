// #import ./march.wgsl

@group(0) @binding(0) var<uniform> gal_escape: vec4u;
@group(0) @binding(1) var<storage, read_write> volume_store: array<vec4f>;

struct VolumePart {
  light: vec3f,
  transmission: vec3f,
  samples: u32,
}

const GAL_ESCAPE_HANDS: u32 = 64u;
const GAL_ESCAPE_EACH: u32 = 48u;
const GAL_ESCAPE_AWAY: f32 = 20.0;
const GAL_ESCAPE_PIXEL: f32 = 0.003;
const GAL_ESCAPE_WIDE: f32 = 0.7;

// source: Roberts (2018), an even spread of draws in three dimensions.
fn galEscapeDraw(n: u32) -> vec3f {
  return fract(0.5 + f32(n) * vec3f(0.8191725134, 0.6710436067, 0.5497004779));
}

fn galEscapeLight(o: vec3f, d: vec3f, dusty: f32) -> vec3f {
  let place = galHead(gal_escape.x, GALAXY_HEAD_PLACE);
  let half = vec3f(place.x, place.x, place.y);
  let near = (-half * sign(d) - o) / d;
  let far = (half * sign(d) - o) / d;
  let begin = max(near.x, max(near.y, near.z));
  let stop = min(far.x, min(far.y, far.z));
  if (stop <= begin) { return vec3f(0.0); }
  galOpen(0u, gal_escape.x, gal_escape.y, gal_escape.z, o, d, begin, stop, GAL_ESCAPE_PIXEL, 0.5);
  gal_rays[0].dusty = dusty;
  return galGo(0u, 1e30, true).light;
}

fn galEscapeHand(hand: u32) {
  var seen = vec3f(0.0);
  var given = vec3f(0.0);
  for (var k = 0u; k < GAL_ESCAPE_EACH; k++) {
    let u = galEscapeDraw(hand * GAL_ESCAPE_EACH + k);
    let up = max(u.x, 0.01);
    let across = sqrt(max(0.0, 1.0 - up * up));
    let turn = GAL_TWO_PI * u.y;
    let r = -GAL_ESCAPE_WIDE * log(max(u.z, 1e-5));
    let d = -vec3f(across * 0.8, across * 0.6, up);
    let o = r * vec3f(cos(turn), sin(turn), 0.0) - GAL_ESCAPE_AWAY * d;
    let weight = up * r * exp(r / GAL_ESCAPE_WIDE);
    seen += weight * galEscapeLight(o, d, 1.0);
    given += weight * galEscapeLight(o, d, 0.0);
  }
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * hand] = vec4f(seen, 0.0);
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * hand + 1u] = vec4f(given, 0.0);
}

@compute @workgroup_size(64) fn galaxyEscape(@builtin(local_invocation_index) hand: u32) {
  galEscapeHand(hand);
}

fn galEscapeSum() {
  var seen = vec3f(0.0);
  var given = vec3f(0.0);
  for (var i = 0u; i < GAL_ESCAPE_HANDS; i++) {
    seen += volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * i].xyz;
    given += volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE_PARTS + 2u * i + 1u].xyz;
  }
  volume_store[gal_escape.y + GALAXY_COLOUR_ESCAPE] = vec4f(select(vec3f(1.0), clamp(seen / given, vec3f(0.02), vec3f(1.5)), given > vec3f(0.0)), 1.0);
}

@compute @workgroup_size(1) fn galaxyEscapeSum() {
  galEscapeSum();
}
