// source: sea-maker/core render.rs froth.
struct Froth { life: f32, fresh: f32, plume: f32, drawn: f32 }
fn froth_light(fr: Froth, lump: f32, facing: f32, star_up: f32, sun: vec3f, sky: vec3f) -> vec3f {
  // source: coast render.rs froth, bubbles of the surf stand up, so that a low star finds their sides, and are thicker than those of the open sea; `drawn` is the share of surf here
  let low = 1.0 - max(star_up, 0.0);
  let mu = max(facing, 0.0) * 0.7 + 0.3 * max(star_up, 0.0) + 0.30 * fr.drawn * low * low; let al = (0.32 + 0.28 * fr.drawn + 0.26 * fr.fresh + 0.10 * fr.life) * (1.0 + 0.55 * lump);
  let skin = (sun * mu * max(1.0 + 0.8 * lump, 0.15) + sky * (1.0 + 0.40 * lump)) * clamp(al, 0.08, 0.85);
  // source: OURS, broken water is a cloud of drops and bubbles that takes nearly nothing from the light: it soaks round every lump, so that a side turned from the star is still bright, and only a deep gap sees less; ESTIMATE, the shares
  let soaked = (sun * (0.16 + 0.84 * smoothstep(-1.0, 0.9, facing)) + sky) * 0.86 * max(1.0 + 0.7 * lump, 0.3);
  return mix(skin, soaked, fr.drawn * fr.fresh) / 3.14159265;
}

// source: sea-maker/core foam.rs rank, how many rms the folding must pass for the foam to cover this share; ours, a fit to 6000 places of the seas under winds of 6 to 30 m/s, tests/unit/engine/render/waters/froth.test.ts
fn froth_level(share: f32) -> f32 {
  let t = sqrt(-log(clamp(share, 1e-5, 0.95)));
  return ((0.1160 * t - 0.6569) * t + 2.5138) * t - 0.7624;
}

// source: sea-maker/core foam.rs read, the life, freshness and bubbles left where the folding passed the level so long ago
fn froth_of(folds: vec4f, beforeFolds: vec4f, sampledS: vec4f, beforeS: vec4f, level: f32) -> Froth {
  let z = folds - level;
  // source: OURS, the moment between two looks at which the folding fell under the level, or the age of foam goes in steps
  let z0 = beforeFolds - level;
  let agesS = mix(beforeS, sampledS, clamp(-z0 / max(z - z0, vec4f(1e-6)), vec4f(0.0), vec4f(1.0)));
  let hard = clamp(z / 0.10, vec4f(0.0), vec4f(1.0));
  let life = hard * 0.96 * pow(max(1.0 - agesS / 7.0, vec4f(0.0)), vec4f(1.25));
  let fresh = hard * (1.0 - smoothstep(vec4f(0.1), vec4f(1.8), agesS));
  let plume = clamp(0.3 + z / 0.3, vec4f(0.0), vec4f(1.0)) * exp(-agesS / 5.0);
  let most = max(vec3f(life.x, fresh.x, plume.x), vec3f(life.y, fresh.y, plume.y));
  let other = max(vec3f(life.z, fresh.z, plume.z), vec3f(life.w, fresh.w, plume.w));
  let both = max(most, other);
  return Froth(both.x, both.y, both.z, 0.0);
}
