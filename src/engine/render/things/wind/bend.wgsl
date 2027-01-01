struct WindWave { k: vec3f, omega: f32, amp: vec3f, phase: f32 }
struct WindNow { mean: vec3f, waves: f32, wave: array<WindWave, 26> }
@group(0) @binding(7) var<uniform> windNow: WindNow;

// source: simulate/motion/plant.ts springResponseLaw and WindWaveField.felt, what a damped spring has of each wave of the wind and how late
fn windFelt(fromEyeM: vec3f, hz: f32, damp: f32) -> vec3f {
  var felt = windNow.mean;
  for (var i = 0u; i < u32(windNow.waves); i++) {
    let one = windNow.wave[i];
    let r = one.omega / (6.2831853 * hz);
    let a = 1.0 - r * r;
    let b = 2.0 * damp * r;
    let turn = dot(one.k, fromEyeM) + one.phase;
    felt += one.amp * ((a * cos(turn) - b * sin(turn)) / (a * a + b * b));
  }
  return felt;
}
// source: WindWaveField.push, drag grows with the square of the wind until crowns fold up
fn windPush(v: vec3f) -> vec3f { let s = length(v); return v * (s / (1.0 + s / 14.0)); }

var<private> wind_axes: mat3x3f;
var<private> wind_from: vec3f;
fn wind_push(p: vec3f, hz: f32, damp: f32) -> vec3f {
  if (windNow.waves <= 0.0) { return vec3f(0.0); }
  let push = windPush(windFelt(wind_from + wind_axes[0] * p.x + wind_axes[1] * p.y + wind_axes[2] * p.z, hz, damp));
  return vec3f(dot(push, wind_axes[0]), dot(push, wind_axes[1]), dot(push, wind_axes[2]));
}

// #import ../../../../makers/shared/motion/law.wgsl
// source: simulate/motion/plant.ts SwayTree and limbBeatHz, the stem as one spring and its limbs as another by how far they stand out
fn tree_swayed(p: vec3f, highM: f32, stemM: f32) -> vec3f {
  if (windNow.waves <= 0.0 || highM <= 0.0 || p.z <= 0.0) { return p; }
  let hz = tree_sway_hz(stemM, highM) / 1.8;
  let stem = wind_push(vec3f(0.0), hz, 0.08) * 0.0028;
  let outM = max(length(p.xy) - stemM, 0.0);
  let limb = (wind_push(p, clamp(3.0 * hz, 1.35 * hz, 9.0), 0.15) - 0.35 * wind_push(vec3f(0.0), 100.0, 1.0)) * 0.003;
  let way = p.xy / max(length(p.xy), 1e-4);
  let share = min(p.z / highM, 1.0);
  return p + vec3f(stem.xy * (0.5 * share * p.z) + limb.xy * outM, dot(limb.xy, way) * outM);
}

// source: simulate/motion/plant.ts grassBladeLean and stemArcPoint
fn herb_swayed(p: vec3f, rootM: vec3f, highM: f32) -> vec3f {
  if (windNow.waves <= 0.0 || highM <= 0.0 || p.z <= 0.0) { return p; }
  let lean = wind_push(rootM, clamp(1.6 / pow(max(highM, 0.05), 0.75), 0.8, 9.0), 0.16) * 0.01 * pow(max(highM, 0.08), 0.35);
  let s = length(lean);
  let share = min(p.z / highM, 1.2);
  let a = 0.93 * tanh(s) * (1.35 + 0.55 * s * s * s) * share;
  return vec3f(p.xy + lean.xy / max(s, 1e-6) * (0.5 * a * p.z), p.z * (1.0 - a * a / 6.0));
}

// source: simulate/motion/plant.ts farPlantLean, a tree far off leans as one
fn far_leaned(p: vec3f, rootM: vec3f, highM: f32, stemM: f32) -> vec3f {
  if (windNow.waves <= 0.0 || highM <= 0.0) { return p; }
  return p + 0.0008 * p.z * vec3f(wind_push(rootM, tree_sway_hz(stemM, highM), 0.08).xy, 0.0);
}
