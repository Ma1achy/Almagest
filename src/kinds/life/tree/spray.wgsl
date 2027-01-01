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

// source: OURS, one corner of a spray of leaves about a mark of a crown: its place and its stuff, then the way it faces and its tone, then where on the spray it lies, in metres, and how many times its area it stands for. `held`: how far sprays spread about a mark, how far they hang or, where grown, how slender they are at the most, and the shares of twigs and of tips. `grown`: whether the mark lies on a leaf that has grown, on a twig that goes the way of `axis`, and faces `faces`. `longM`: how long the shoot or strand is that a spray stands for. `headM`: how wide a blossom or a fruit is, and of a mark on one the fourth number is two more
// source: ESTIMATE, how much the leaves of a tree that has not grown lie flat under the sky
const LIES_FLAT = 0.5;
// source: OURS, blossom smaller than the sprays that would stand for it lies on the leaves about it
fn tree_strewn(headM: f32, share: f32, sideM: f32) -> bool { return headM < sideM * sqrt(min(1.0, share)); }
fn tree_spray_basis(mark: vec4f, axis: vec3f, faces: vec3f, grown: bool, number: u32, marks: u32, own: f32, crown: vec3f, held: vec4f, longM: f32, headM: f32, share: f32, sideM: f32) -> array<vec4f, 4> {
  let lot = fract(vec4f(0.8566749, 0.7338919, 0.6287067, 0.5385973) * f32(number % 4093u + 1u) + f32(number / 4093u) * 0.2360680 + own * vec4f(3.17, 5.71, 7.31, 1.93));
  let head = mark.w > 1.5;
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
  let about = spread * pow(lot.z, 0.4) * way;
  // source: OURS, the sprays that share a leaf lie along it, side by side in its plane
  let at = mark.xyz + select(select(vec3f(about.x, about.y, 0.6 * about.z), hung, hanging), 0.3 * about + 0.7 * dot(about, axis) * axis - 0.25 * dot(about, faces) * faces, grown);
  let over = normalize(0.35 * outward + vec3f(0.0, 0.0, LIES_FLAT) + 1.2 * (2.0 * vec3f(lot.w, lot.x, lot.y) - vec3f(1.0)));
  let lying = normalize(cross(cross(over, select(way + 0.6 * outward, vec3f(0.4 * way.x, 0.4 * way.y, -1.0), hanging) + vec3f(0.01)), over));
  // source: ESTIMATE, blossom, tips and twigs come in sprays of half the side, four for each that their area would give
  let many = 1.0 + 3.0 * (held.z + select(held.w, 0.0, grown));
  let twigs = 4.0 * held.z / many;
  let stands = fract(0.754877666 * f32(number % marks) + 0.381966 * f32(number / marks) + 0.569840291 * own);
  // source: ESTIMATE, a head of blossom is loose and shows as some four flat parts, and it is never told by smaller ones: there are the fewer of them, and the rest are leaves
  let partM = 0.5 * headM;
  let headed = 0.5 * sideM * sqrt(many);
  let whole = select(1.0, min(1.0, pow(headed / max(partM, 1e-6), 2.0)), headM > 0.0);
  let blooms = select(stands < twigs + 4.0 * held.w / many * whole, head, grown) && headM > 0.0;
  let stuff = select(select(1.0, 3.0, blooms), 2.0, stands < twigs);
  // source: OURS, a spray on a grown twig lies in the plane of the leaf there and goes the way of its twig, and a twig goes that way itself
  let twig = normalize(axis + 0.15 * way);
  let in_leaf = twig - dot(twig, faces) * faces;
  let sheet = select(normalize(in_leaf + 1e-4 * vec3f(faces.y, faces.z, -faces.x)), twig, stuff == 2.0);
  let along = select(lying, sheet, grown);
  let up = select(over, normalize(faces - dot(faces, sheet) * sheet + 1e-4 * vec3f(sheet.y, sheet.z, -sheet.x)), grown);
  // source: OURS, sprays are small at the edge of a crown, where they stand against the sky, and large within; the mean of their areas stays one
  let wanted = sideM * select(1.0, 0.5, select(stuff > 1.5, stuff == 2.0, grown)) * sqrt(many) * select(mix(1.3, 0.7, mark.w * mark.w), 1.0, grown) * (0.75 + 0.5 * lot.x);
  // source: OURS, a spray that stands for blossom or fruit is no wider than one head of it, and covers the more of its own place, until it covers all of it
  let side = select(wanted, select(partM, min(wanted, max(headM, wanted * sqrt(min(1.0, share)))), grown || headed > partM), stuff == 3.0);
  // source: ESTIMATE, a twig is some sixteen times as long as it is wide
  // source: OURS, a grown spray or twig is as long as the shoot or the strand that it stands for, and no longer, unless it must cover more than that
  let reaches = 0.5 * pow(longM / max(side, 1e-6), 2.0);
  let slender = select(select(1.6, 16.0, stuff == 2.0), clamp(reaches, 1.6, select(select(hangs, 1.6, stuff == 3.0), 16.0, stuff == 2.0)), grown);
  // source: OURS, a grown twig ends at the leaves that it bears
  let back = select(0.5, 1.0, grown && stuff == 2.0) * sqrt(2.0 * slender);
  return array<vec4f, 4>(vec4f(at, stuff), vec4f(up, 0.25 + 0.5 * lot.z), vec4f(along, slender), vec4f(side, wanted, back, 0.0));
}

fn tree_spray_vertex(basis: array<vec4f, 4>, corner: u32) -> array<vec4f, 3> {
  let at = basis[0].xyz;
  let up = basis[1].xyz;
  let along = basis[2].xyz;
  let side = basis[3].x;
  let wanted = basis[3].y;
  let leaf = flora_leaf(corner, basis[2].w);
  let q = vec3f(leaf.x, leaf.y, leaf.z - basis[3].z);
  let p = at + side * (up * q.x + cross(along, up) * q.y + along * q.z);
  return array<vec4f, 3>(vec4f(p, basis[0].w), basis[1], vec4f(side * q.y, side * q.z, max(1.0, pow(wanted / max(side, 1e-6), 2.0)), 0.0));
}

fn tree_spray_corner(mark: vec4f, axis: vec3f, faces: vec3f, grown: bool, number: u32, marks: u32, corner: u32, own: f32, crown: vec3f, held: vec4f, longM: f32, headM: f32, share: f32, sideM: f32) -> array<vec4f, 3> {
  return tree_spray_vertex(tree_spray_basis(mark, axis, faces, grown, number, marks, own, crown, held, longM, headM, share, sideM), corner);
}
