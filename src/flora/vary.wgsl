// What makes one tree unlike the next of the same grown form: vary.ts says what and why, and a test holds the two together (tests/unit/vary.test.ts).
// `what`: 16 bits its own number, then two of 8 bits how far its top stands from over its foot, in thousandths of its height. 0: the form as it was grown.
fn vary_chance(what: u32, k: u32) -> f32 { let a = ((what & 0xffffu) * (2u * k + 3u) + 7919u * k) % 65521u; return f32((a * 251u + 4093u) % 65521u) / 65521.0; }
fn vary_density(what: u32) -> f32 { return select(1.0, 0.76 + 0.24 * vary_chance(what, 1u), what != 0u); }
fn vary_wave(z: vec2f, what: u32, k: u32, up: f32) -> f32 { let a = 6.2831853 * vary_chance(what, k) + up; return z.x * cos(a) + z.y * sin(a); }
fn vary_times(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
// A place of the form, m, and how far it is turned about the stem, radians. `wide`, `tall`: radius and height of the form.
fn vary_place(p: vec3f, what: u32, wide: f32, tall: f32) -> vec4f {
  if (what == 0u) { return vec4f(p, 0.0); }
  let h = clamp(p.z / tall, 0.0, 1.2);
  let r = length(p.xy);
  let one = select(vec2f(1.0, 0.0), p.xy / max(r, 1e-6), r > 1e-6);
  let two = vary_times(one, one);
  let three = vary_times(two, one);
  let five = vary_times(three, two);
  let far = smoothstep(0.03, 0.35, r / max(wide, 0.15 * tall));
  let reach = 1.0 + far * (0.08 * (vary_chance(what, 3u) - 0.5) + 0.05 * vary_wave(one, what, 4u, 1.5 * h) + 0.07 * vary_wave(three, what, 5u, -6.0 * h) + 0.09 * vary_wave(five, what, 6u, 9.0 * h));
  let swing = 0.5 * (vary_chance(what, 2u) - 0.5) * h + far * (0.12 * vary_wave(two, what, 7u, 5.0 * h) + 0.13 * vary_wave(five, what, 8u, -8.0 * h));
  let lift = r * far * smoothstep(0.06, 0.25, h) * (0.12 * (vary_chance(what, 9u) - 0.5) + 0.1 * vary_wave(two, what, 10u, -4.0 * h) + 0.11 * vary_wave(five, what, 11u, 7.0 * h));
  let lean = (vec2f(f32((what >> 16u) & 255u), f32((what >> 24u) & 255u)) - 128.0) * 0.001 * tall * h * h;
  let c = cos(swing);
  let s = sin(swing);
  return vec4f(reach * vec2f(p.x * c - p.y * s, p.x * s + p.y * c) + lean, p.z * (1.0 + 0.2 * (vary_chance(what, 12u) - 0.5)) + lift, swing);
}
fn vary_turned(v: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
