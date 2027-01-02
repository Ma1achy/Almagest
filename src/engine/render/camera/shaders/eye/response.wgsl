struct ResponsePass {
  size: vec4u,
  cells: vec4u,
  used_to: vec4f,
  rods: vec4f,
  tint: vec4f,
  field_gone: vec4f,
}

@group(0) @binding(0) var<uniform> eye: ResponsePass;
@group(0) @binding(1) var<storage, read> seen_in: array<vec4f>;
@group(0) @binding(2) var<storage, read> gone: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> shown_out: array<vec4f>;

// #import ../../../shaders/srgb.wgsl

// source: Naka & Rushton (1966): answer = light^n / (light^n + half^n), n = .73 of Hunt's model of colour appearance (1995), within the .7 to 1 measured in single cones
fn answer(light: f32, half: f32) -> f32 {
  let x = pow(max(light, 0.0) / half, 0.73);
  return x / (1.0 + x);
}

// source: Hunt's luminance adaptation of cones and rods as the half answers of Pattanaik et al. (2000), cd/m2
fn cone_half(used_to: f32) -> f32 {
  let k = pow(1.0 / (5.0 * used_to + 1.0), 4.0);
  return 12.9223 * used_to / (k * used_to + 0.171 * (1.0 - k) * (1.0 - k) * pow(used_to, 1.0 / 3.0));
}
fn rod_half(used_to: f32) -> f32 {
  let j = 1.0 / (5e5 * used_to + 1.0);
  return 2.5874 * used_to / (19000.0 * j * j * used_to + 0.2615 * pow(1.0 - j * j, 4.0) * pow(used_to, 1.0 / 6.0));
}

// source: a bleached eye behaves as if it looked through a steady light (Stiles & Crawford 1932): for cones raised with the share gone as Dowling and Rushton found, for rods in step with the free opsin, whose last tenths go at .22 decades a minute where Lamb (1981) measured .24. How strong each light is, is an ESTIMATE, set so that rods take over from cones some ten minutes after a full bleach
fn cone_veil(lost: f32) -> f32 { return 0.0707 * (pow(10.0, 4.5 * lost) - 1.0); }
fn rod_veil(lost: f32) -> f32 { return 6.7 * lost; }

fn gone_at(pixel: vec2u) -> vec4f {
  let place = (vec2f(pixel) + 0.5) / vec2f(eye.size.xy) * vec2f(eye.cells.xy) - 0.5;
  let low = vec2u(clamp(floor(place), vec2f(0.0), vec2f(eye.cells.xy - 1u)));
  let high = min(low + 1u, eye.cells.xy - 1u);
  let f = clamp(place - vec2f(low), vec2f(0.0), vec2f(1.0));
  let wide = eye.cells.x;
  return mix(mix(gone[low.y * wide + low.x], gone[low.y * wide + high.x], f.x), mix(gone[high.y * wide + low.x], gone[high.y * wide + high.x], f.x), f.y);
}

@compute @workgroup_size(8, 8)
fn seen_as_picture(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= eye.size.x || gid.y >= eye.size.y) { return; }
  let at = gid.y * eye.size.z + gid.x;
  let light = max(seen_in[at].rgb, vec3f(0.0));
  let lost = gone_at(gid.xy);
  // source: ESTIMATE: an eye is never quite still, so no place loses more than three quarters of its catch
  let caught = light * max(vec3f(1.0) - lost.rgb, vec3f(0.25)) / max(vec3f(1.0) - eye.field_gone.rgb, vec3f(0.25));
  let bright = rec709_luma(caught);
  let veil = rec709_luma(vec3f(cone_veil(lost.r), cone_veil(lost.g), cone_veil(lost.b)));
  let cones = answer(bright, cone_half(max(eye.used_to.x + veil, 1e-6)));
  // source: colours pale as the answer nears its ceiling; the course is the camera look's own
  let paled = clamp((cones - 0.65) / 0.35, 0.0, 1.0);
  let colour = mix(caught / max(bright, 1e-12), vec3f(1.0), 0.85 * paled * paled);
  // source: rods fall silent in the light as .04 / (.04 + light), Pattanaik et al. (2000); how light the night is drawn on a screen is an ESTIMATE
  let dim = dot(light, eye.rods.xyz) * (1.0 - lost.w);
  let rods = eye.tint.w * 0.04 / (0.04 + eye.used_to.y) * answer(dim, rod_half(max(eye.used_to.y + rod_veil(lost.w), 1e-8)));
  let picture = clamp(cones * colour + rods * eye.tint.rgb, vec3f(0.0), vec3f(1.0));
  let shown = rec709_luma(picture);
  let least = eye.used_to.z;
  shown_out[at] = vec4f(linear_to_srgb(picture * max(0.0, shown - least) / (max(shown, 1e-9) * (1.0 - least))), 1.0);
}
