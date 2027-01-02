// source: cloud/living-places adea8756b living-ground/draw main.rs dress, a leaf's veins, net and sick spots
struct LeafMarks { vein: f32, net: f32, fleck: f32, yellow: f32, dead: f32, line: f32, thin: f32 }
const LEAF_UNMARKED = LeafMarks(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
var<private> leaf_marks: LeafMarks = LEAF_UNMARKED;

fn leaf_is_marked(m: LeafMarks) -> bool { return any(vec4f(m.vein, m.net, m.fleck, m.yellow) != vec4f(0.0)) || any(vec3f(m.dead, m.line, m.thin) != vec3f(0.0)); }
fn rgb_columns() -> mat3x3f { return mat3x3f(substance_row(RGB_STUFFS.x).sent, substance_row(RGB_STUFFS.y).sent, substance_row(RGB_STUFFS.z).sent); }
fn rgb_in_bands(rgb: vec3f) -> vec3f { return rgb_columns() * rgb; }

fn leaf_sent(sent: vec3f, m: LeafMarks, rgb: mat3x3f) -> vec3f {
  var c = sent * ((1.0 + 0.03 * m.net) * (1.0 - 0.13 * m.line));
  c = mix(c, min(c * 1.45 + vec3f(0.02), max(rgb * vec3f(0.30, 0.34, 0.22), c)), 0.6 * m.vein);
  c *= (1.0 + 0.10 * m.fleck) * (vec3f(1.0) + rgb * vec3f(0.7, 0.22, 0.0) * m.yellow);
  return mix(c, rgb * vec3f(0.15, 0.088, 0.035), 0.8 * m.dead);
}

fn leaf_through(through: vec3f, m: LeafMarks, rgb: mat3x3f) -> vec3f {
  let c = through * ((1.0 - 0.05 * m.net) * (1.0 - 0.5 * m.vein) * (1.0 + 0.10 * m.fleck) * (1.0 - 0.30 * m.line) * (1.0 + 0.12 * m.thin)) * (vec3f(1.0) + rgb * vec3f(0.5, 0.1, 0.0) * m.yellow);
  return mix(c, rgb * vec3f(0.05, 0.02, 0.004), 0.8 * m.dead);
}
