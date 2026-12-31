// source: cloud/land-kinds render.ts gloss, water over ground lies 65 parts in a hundred flatter than what is under it, is the smoother the more there is, and leaves the face below its own gloss only where it is dry
fn filmOver(ground: Skin, up: vec3f, wet: f32) -> Skin {
  var o = ground;
  o.coat = clamp(wet, 0.0, 1.0);
  o.coat_n = normalize(mix(ground.n, up, 0.65));
  o.coat_rough = 0.15 - 0.1 * o.coat;
  o.front = ground.front * (1.0 - o.coat);
  return o;
}
