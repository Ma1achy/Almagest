struct Flesh {
  depth_mm: f32,
  shade: f32,
}

// source: lid margin 2 mm, tarsal plate 10 to 12 mm high above and 4 mm below, skin crease 8 to 10 mm above the margin, first artery 2 to 4 mm above it: textbook anatomy. Thickness past the plate, unevenness and width of the vessels are ESTIMATES.
fn flesh_at(lid: Lid, u: f32, above: f32) -> Flesh {
  let past_plate = smoothstep(lid.plate - 1.5, lid.plate + 1.5, above);
  let uneven = 1.0 + 0.16 * smooth_chance(vec2f(u, above) / 3.1, 61u) + 0.1 * smooth_chance(vec2f(u, above) / 1.2, 62u);
  let doubled = 0.9 * exp(-pow((above - lid.fold) / 1.1, 2.0));
  let depth = lid.thickness * mix(1.0, 0.72, past_plate) * uneven + doubled;
  let wander = above + 1.4 * smooth_chance(vec2f(u / 4.0, 3.0), 63u);
  let artery = exp(-pow((wander - 3.0) / 0.45, 2.0));
  let branch = 1.0 - smoothstep(0.02, 0.09, abs(smooth_chance(vec2f(u / 2.2, above / 5.0), 64u)));
  let roots = lid.roots * smoothstep(-0.7, 0.7, above) * (1.0 - smoothstep(0.9, 2.3, above)) * smoothstep(lid.lashes.x - 1.0, lid.lashes.x + 1.0, u) * (1.0 - smoothstep(lid.lashes.y - 1.0, lid.lashes.y + 1.0, u));
  return Flesh(depth + 0.35 * artery + 0.2 * branch * past_plate, 1.0 - roots);
}

// source: shared walk of light through epidermis and blooded skin (src/core/physics/matter/substances/living.ts), its fall with thickness taken as exponential about the mean lid
fn light_through(lid: Lid, u: f32, above: f32, through: vec3f, per_mm: vec3f) -> vec3f {
  let flesh = flesh_at(lid, u, above);
  return through * exp(-per_mm * (flesh.depth_mm - lid.thickness)) * flesh.shade;
}
