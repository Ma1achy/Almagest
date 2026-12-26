// Echoes of knocks, or a laser's way there and back, from the distances of the picture (engine/camera/senses/pass.ts). The law of `answer` is that of
// engine/camera/senses/sense.ts. View axes: right, down, back; metres from the eye. Follows nothing; the entry points share one set of bindings.
struct Knocks { at: vec4f, e: vec4f }   // m right, ahead, over the ground, moment s; strength in each pitch
struct Sense {
  size: vec2f, focal: f32, each_px: f32,   // of the picture; pixels an answer is wide
  up: vec3f, sound: f32,                   // straight up; m/s, 0: a laser
  loss: vec3f, at: f32,                    // energy lost, 1/m, in each pitch; s
  pad: vec3f, running: f32,                // 1: the knocks return
  wave: vec3f, every: f32,                 // m; s
  bell: vec3f, count: f32,                 // deviation of each pitch's blur, answers wide; knocks
  scale: vec2f, front: f32, memory: f32,   // the laser's near end and 1 / log(far / near); s, s
  knocks: array<Knocks, 4>,
  skins: array<vec4f, 6>,                  // share thrown back, bumps, how they shrink: rock, glass, dust, crystal, silicone, melt
}
@group(0) @binding(0) var<uniform> sense: Sense;
@group(0) @binding(1) var way: texture_2d<f32>;                              // km along the ray, 0: nothing
@group(0) @binding(2) var<storage, read_write> stood: array<vec4f, 4>;      // where the knocks fell
@group(0) @binding(3) var heard: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var from_t: texture_2d<f32>;
@group(0) @binding(5) var<uniform> across: vec4f;                           // which way the bell runs; 1: the coarse picture of the low pitch

@group(0) @binding(6) var through: texture_2d<f32>;                          // its last number where a thing stands: which skin, from 1

const GAIN = 64.0;   // half floats end near 6e-8
const FAR_M = 5000.0;

fn ray_at(px: vec2f) -> vec3f { return vec3f((px - 0.5 * sense.size) / sense.focal, -1.0); }
fn metres(px: vec2f) -> f32 {
  let n = vec2f(textureDimensions(way));
  return textureLoad(way, vec2i(clamp(px / sense.size * n, vec2f(0.0), n - 1.0)), 0).x * 1000.0;
}
fn place_at(px: vec2f) -> vec3f { return normalize(ray_at(px)) * metres(px); }
fn seen_at(p: vec3f) -> vec2f { return p.xy / max(-p.z, 1e-6) * sense.focal + 0.5 * sense.size; }
fn outside(px: vec2f) -> bool { return any(px < vec2f(0.0)) || any(px >= sense.size); }

// The ground under a knock: down along the upright line there, the first place that lies behind what is seen. Out of the picture, level with the ground under the eye.
@compute @workgroup_size(1) fn knock_places() {
  let low = vec2f(0.5 * sense.size.x, sense.size.y - 1.0);
  let below = metres(low);
  let high = select(2.0, clamp(-dot(normalize(ray_at(low)), sense.up) * below, 0.5, 200.0), below > 0.0);
  let up = sense.up;
  let looks = select(vec3f(0.0, -1.0, 0.0), vec3f(0.0, 0.0, -1.0), abs(up.z) < 0.95);
  let ahead = normalize(looks - up * dot(looks, up));
  let right0 = vec3f(1.0, 0.0, 0.0) - ahead * ahead.x - up * up.x;
  let right = normalize(right0 + vec3f(1e-9, 0.0, 0.0));
  for (var k = 0u; k < u32(sense.count); k++) {
    let q = sense.knocks[k].at;
    let foot = right * q.x + ahead * q.y;
    let reach = 0.6 * length(q.xy) + 0.5;
    var rise = -high;
    var free = false;
    for (var i = 0; i < 64; i++) {
      let h = -high + reach * (1.0 - f32(i) / 31.5);
      let p = foot + up * h;
      if (p.z > -0.05) { continue; }
      let px = seen_at(p);
      if (outside(px)) { continue; }
      let d = metres(px);
      if (d <= 0.0 || length(p) < d) { free = true; continue; }
      if (free) { rise = h; break; }
    }
    stood[k] = vec4f(foot + up * (rise + q.z), q.w);
  }
}

// Does something seen in the picture stand between two places? What the picture hides is not known here.
fn hidden(a: vec3f, b: vec3f) -> bool {
  for (var i = 0; i < 12; i++) {
    let p = mix(a, b, (f32(i) + 0.5) / 12.0);
    if (p.z > -0.05) { return false; }
    let px = seen_at(p);
    if (outside(px)) { continue; }
    let d = metres(px);
    let l = length(p);
    if (d > 0.0 && l > d * 1.02 + 0.05 && l < d * 1.1 + 4.0) { return true; }
  }
  return false;
}

fn answer(skin: vec3f, e: vec3f, n: vec3f, ray: vec3f, back: f32, to: vec3f, shut: bool) -> vec3f {
  let dist = length(to);
  if (dist < 0.02) { return vec3f(0.0); }
  let w = to / dist;
  let nl = dot(n, w);
  let nv = max(-dot(n, ray), 0.03);
  let past = max(dot(reflect(ray, n), w), 0.0);
  var pass_ = vec3f(1.0);
  if (nl <= 0.0) { pass_ = vec3f(0.10, 0.004, 0.0); } else if (shut) { pass_ = vec3f(0.22, 0.02, 0.0005); }
  let h = skin.y * pow(min(sense.wave, vec3f(1.0)), vec3f(skin.z));
  let x = 6.2831853 * h * (max(nl, 0.05) + nv) / sense.wave;
  let coh = exp(-x * x);
  // The mirror's share leaves within a lobe that narrows with the pitch.
  let sharp = min(6.0 / sense.wave, vec3f(900.0));
  let lobe = coh * (sharp + 2.0) / 6.2831853 * pow(vec3f(past), sharp);
  let rough = max(1.0 - coh, vec3f(0.04)) / 3.14159265;
  return e * pass_ * skin.x * (rough * max(nl, 0.05) + min(lobe, vec3f(40.0)) * max(nl, 0.0)) / max(dist * dist, 0.05) * exp(-sense.loss * (dist + back));
}
fn stands(moment: f32, late: f32) -> f32 {
  let age = sense.at - moment - late;
  if (sense.running < 0.5) { return select(14.0 * exp(-max(age, 0.0) / sense.front) + exp(-max(age, 0.0) / sense.memory), 0.0, age < 0.0); }
  let since = age - floor(age / sense.every) * sense.every;
  return 14.0 * exp(-since / sense.front) + exp(-since / sense.memory) / (1.0 - exp(-sense.every / sense.memory));
}

// Outward normal from the places beside this one, on the side that lies nearer in depth.
fn normal_at(px: vec2f, p: vec3f) -> vec3f {
  var d = array<vec3f, 2>();
  for (var k = 0; k < 2; k++) {
    let o = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), k == 0);
    let a = place_at(px + o);
    let b = place_at(px - o);
    let there = vec2<bool>(any(a != vec3f(0.0)) && !outside(px + o), any(b != vec3f(0.0)) && !outside(px - o));
    d[k] = select(p - b, a - p, there.x && (!there.y || abs(length(a) - length(p)) < abs(length(b) - length(p))));
  }
  let n = cross(d[1], d[0]);
  let l = length(n);
  if (l < 1e-20) { return -normalize(p); }
  return n / l * select(1.0, -1.0, dot(n, p) > 0.0);
}

@compute @workgroup_size(8, 8) fn sense_answer(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(heard))) { return; }
  let px = (vec2f(id.xy) + 0.5) * sense.each_px;
  let p = place_at(px);
  let back = length(p);
  if (back <= 0.0) { textureStore(heard, id.xy, vec4f(0.0)); return; }
  let n = normal_at(px, p);
  let ray = p / back;
  if (sense.sound <= 0.0) {
    // How far, along the scale, and the share a dull face at this slant sends back.
    textureStore(heard, id.xy, vec4f(clamp(log(max(back / sense.scale.x, 1.0)) * sense.scale.y, 0.0, 1.0), max(-dot(n, ray), 0.0), 1.0, 0.0));
    return;
  }
  // Ground hides all, 255, and is taken for rock; so is what does not say.
  let told = u32(textureLoad(through, vec2i(clamp(px / sense.size * vec2f(textureDimensions(through)), vec2f(0.0), vec2f(textureDimensions(through)) - 1.0)), 0).a * 255.0 + 0.5);
  let skin = sense.skins[select(0u, told - 1u, told > 0u && told < 7u)].xyz;
  var all = vec3f(0.0);
  if (back < FAR_M) {
    for (var k = 0u; k < u32(sense.count); k++) {
      let s = stood[k];
      let to = s.xyz - p;
      let now = stands(s.w, (length(to) + back) / sense.sound);
      if (now < 1e-6) { continue; }
      let shut = dot(n, to) > 0.0 && hidden(p + n * (0.004 + 0.002 * back), s.xyz);
      all += answer(skin, sense.knocks[k].e.xyz, n, ray, back, to, shut) * now;
    }
  }
  textureStore(heard, id.xy, vec4f(min(all * GAIN, vec3f(6e4)), 1.0));
}

// The low pitch blurs so widely that a picture a quarter as wide holds it.
@compute @workgroup_size(8, 8) fn sense_shrink(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(heard))) { return; }
  let last = vec2i(textureDimensions(from_t)) - 1;
  var sum = vec4f(0.0);
  for (var i = 0; i < 16; i++) { sum += textureLoad(from_t, min(vec2i(id.xy) * 4 + vec2i(i & 3, i >> 2u), last), 0); }
  textureStore(heard, id.xy, sum / 16.0);
}
@compute @workgroup_size(8, 8) fn sense_bell(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(heard))) { return; }
  let last = vec2i(textureDimensions(from_t)) - 1;
  let s = max(select(vec3f(0.01, sense.bell.yz), vec3f(sense.bell.x / 4.0, 0.01, 0.01), across.z > 0.5), vec3f(0.01));
  let r = i32(min(ceil(3.0 * max(s.x, max(s.y, s.z))), 40.0));
  var sum = vec3f(0.0);
  var all = vec3f(0.0);
  for (var i = -r; i <= r; i++) {
    let w = exp(-0.5 * f32(i * i) / (s * s));
    sum += w * textureLoad(from_t, clamp(vec2i(id.xy) + i * vec2i(across.xy), vec2i(0), last), 0).xyz;
    all += w;
  }
  textureStore(heard, id.xy, vec4f(sum / all, 1.0));
}
