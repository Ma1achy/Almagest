// source: OURS, one corner of a limb in five sides, and the way it faces; two pieces meet in one ring, across the way they share
const LIMB_SIDES = 5u;
fn tree_limb_corner(a: vec4f, b: vec4f, leaves: vec3f, arrives: vec3f, v: u32) -> array<vec3f, 2> {
  let k = v % 6u;
  let far = k == 2u || k == 4u || k == 5u;
  let side = f32(v / 6u) + select(0.0, 1.0, k == 1u || k == 2u || k == 4u);
  let end = select(a, b, far);
  let along = select(leaves, arrives, far);
  let x = normalize(cross(along, select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), abs(along.x) > 0.8)));
  let turn = 6.2831853 * side / f32(LIMB_SIDES);
  let way = cos(turn) * x + sin(turn) * cross(along, x);
  return array<vec3f, 2>(end.xyz + end.w * way, way);
}

// source: OURS, one corner of a spray of leaves about a mark of a crown: its place and its stuff, then the way it faces and its tone. `held`: how far sprays spread about a mark, how far they hang, and the shares of twigs and of tips. `lies`: how much the leaves lie flat under the sky
fn tree_spray_corner(mark: vec4f, number: u32, marks: u32, corner: u32, own: f32, crown: vec3f, held: vec4f, lies: f32, sideM: f32) -> array<vec4f, 2> {
  let lot = fract(vec4f(0.8566749, 0.7338919, 0.6287067, 0.5385973) * f32(number % 4093u + 1u) + f32(number / 4093u) * 0.2360680 + own * vec4f(3.17, 5.71, 7.31, 1.93));
  let middle = vec3f(0.0, 0.0, 0.5 * (crown.y + crown.z));
  let outward = normalize((mark.xyz - middle) / vec3f(crown.x, crown.x, max(0.5 * (crown.z - crown.y), 0.01)) + vec3f(0.0, 0.0, 0.3));
  let turn = 6.2831853 * lot.x;
  let level = 2.0 * lot.y - 1.0;
  let flat = sqrt(max(0.0, 1.0 - level * level));
  let way = vec3f(flat * cos(turn), flat * sin(turn), level);
  let spread = held.x;
  let hangs = held.y;
  // source: OURS, hanging twigs come as three strands from each mark, and their leaves close about them
  let strand = fract(vec3f(0.8191725, 0.6710436, 0.5497005) * f32(number % marks + 1u) + 0.3819660 * f32(number / marks % 3u));
  // source: makers/life/flora/growth/grow.ts hang(), how long a strand is and how far above the ground it ends
  let long = min(hangs * (0.45 + 0.75 * strand.z), max(0.3, mark.z - 0.5 - 1.2 * strand.x));
  // source: makers/life/flora/growth/grow.ts hang() and leaves(), a strand goes on in the way of its twig and bends down within some 0.8 m, and leaves stand on the last 1.3 m of a twig, so that a short strand has some before it; fitted to its steps within 0.05 m
  let s = mix(-max(0.0, 1.3 - long), long, lot.w);
  let hanged = max(s, 0.0);
  let along_twig = min(s, 0.0) + 0.8 * (1.0 - exp(-hanged / 0.8));
  let falls = hanged - 0.3 * (1.0 - exp(-hanged / 0.3));
  let rim = normalize(vec3f(mark.x, mark.y, 0.01));
  let hung = vec3f(spread * (2.0 * strand.x - 1.0) + 0.12 * spread * way.x + along_twig * rim.x, spread * (2.0 * strand.y - 1.0) + 0.12 * spread * way.y + along_twig * rim.y, -falls);
  let hanging = hangs > 0.0;
  let at = mark.xyz + select(spread * pow(lot.z, 0.4) * vec3f(way.x, way.y, 0.6 * way.z), hung, hanging);
  let up = normalize(0.35 * outward + vec3f(0.0, 0.0, lies) + 1.2 * (2.0 * vec3f(lot.w, lot.x, lot.y) - vec3f(1.0)));
  let along = normalize(cross(cross(up, select(way + 0.6 * outward, vec3f(0.4 * way.x, 0.4 * way.y, -1.0), hanging) + vec3f(0.01)), up));
  // source: ESTIMATE, blossom, tips and twigs come in sprays of half the side, four for each that their area would give
  let many = 1.0 + 3.0 * (held.z + held.w);
  let twigs = 4.0 * held.z / many;
  let stands = fract(0.754877666 * f32(number % marks) + 0.381966 * f32(number / marks) + 0.569840291 * own);
  let stuff = select(select(1.0, 3.0, stands < twigs + 4.0 * held.w / many), 2.0, stands < twigs);
  // source: OURS, sprays are small at the edge of a crown, where they stand against the sky, and large within; the mean of their areas stays one
  let side = sideM * select(1.0, 0.5, stuff > 1.5) * sqrt(many) * mix(1.3, 0.7, mark.w * mark.w) * (0.75 + 0.5 * lot.x);
  // source: ESTIMATE, a twig is some sixteen times as long as it is wide
  let slender = select(1.6, 16.0, stuff == 2.0);
  let leaf = flora_leaf(corner, slender);
  let q = vec3f(leaf.x, leaf.y, leaf.z - 0.5 * sqrt(2.0 * slender));
  let p = at + side * (up * q.x + cross(along, up) * q.y + along * q.z);
  return array<vec4f, 2>(vec4f(p, stuff), vec4f(up, 0.25 + 0.5 * lot.z));
}
