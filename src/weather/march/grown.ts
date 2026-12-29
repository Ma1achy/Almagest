/**
 * The field and the march with clouds grown in voxels (towers.wgsl), where the old program had them: `Sky::cloud`, `Sky::clear` and `Sky::way` of clouds.rs, and four places of render.rs `ray_`.
 * The texts without towers stay as they are, and so does all that is drawn with them.
 */
import shine from './shine.wgsl?raw';
import towers from './towers.wgsl?raw';

function put(text: string, edits: readonly (readonly [string, string])[]): string {
  for (const [from, to] of edits) { if (text.split(from).length !== 2) throw new Error(`The towers do not find their place in the shader: ${from.slice(0, 60)}`); text = text.replace(from, () => to); }
  return text;
}
/** A grown cloud adds to what the pages have; it is all heap. No leap passes the nearest one. */
export const withTowers = (field: string) => `${put(field, [['fn cloud_at(', 'fn cloud_pages('], ['fn clear_way(', 'fn clear_pages(']])}
${towers}
fn cloud_at(p: vec3f, foot: f32) -> Cloud { var o = cloud_pages(p, foot); let much = grown_at(p, foot); if (much > 0.0) { o.drops += much; o.c[9] = 1.0; o.c[10] = 1.0; o.c[15] = 9.0; } return o; }
fn clear_way(p: vec3f, z: f32, am: f32) -> f32 { let near_ = grown_way(p); if (near_ <= 0.0) { return 0.0; } return min(clear_pages(p, z, am), near_); }`;
/** Near one the ray walks as in a layer a kilometre thick; elsewhere no step passes it. What is grown is lit as a heap, never as a flat sheet. */
export const marchTowers = (march: string) => put(march, [
  ['      var fine = (0.022 + 2.2 * foot)', '      let nigh = grown_way(p); if (nigh <= 0.0) { inn = min(inn, 1.0); hard = true; }\n      var fine = (0.022 + 2.2 * foot)'],
  ['clear_way(p, z, am))); }\n', 'clear_way(p, z, am))); }\n      if (nigh > 0.0) { dt = min(dt, max(nigh, 0.02)); }\n'],
  ['var tx = 0.0; var c: array<f32, 24>;', 'var tx = 0.0; var c: array<f32, 24>; var grown = false;'],
  ['e = vec2f(f.drops + ra, f.ice); cl = e.x + e.y > 1e-5;', 'e = vec2f(f.drops + ra, f.ice); cl = e.x + e.y > 1e-5; grown = f.c[15] > 8.0;'],
  ['let icy = (', 'let icy = !grown && ('],
  ['let sheet = !far &&', 'let sheet = !grown && !far &&'],
  ['let heap = select(c[10], c[9], zx > c[1]) *', 'let heap = select(select(c[10], c[9], zx > c[1]), 1.0, grown) *'],
]);
/**
 * And with their own light, read from the grid that the core has solved (shine.wgsl), after `marchTowers`: grown cloud is lit by it, the eye looks through the scaled cloud but close to the star, and the air among them lies in
 * their shadow. What stands on the pages keeps the light it had.
 */
export const marchShine = (march: string) => `${put(march, [
  ['var close = 0; var n = 0u; var seen_at = vec2f(0.0);', 'var close = 0; var n = 0u; var seen_at = vec2f(0.0); var t2 = 0.0; let plain = sm(0.970, 0.996, cs); let own = vec3f(dot(shine.e.xyz, d), dot(shine.n.xyz, d), dot(shine.c.xyz, d));'],
  ['(0.55 + 0.6 * hz); var e = vec2f(0.0);', '(0.55 + 0.6 * hz); dt = min(dt, shine_stride(p, t)); var e = vec2f(0.0);'],
  ['sa = add_(by_(mul_(over_(sum, ext), sun), qp),', 'sa = add_(by_(mul_(over_(sum, ext), sun), qp * shine_open(shine_arc(m))),'],
  ['* (0.35 + 0.9 * hz); last_z = z;', '* (0.35 + 0.9 * hz); next = min(next, t + 0.7 * shine_stride(p, t)); last_z = z;'],
  ['let tcl = exp(-tc);', 'let tcl = mix(exp(-t2), exp(-tc), plain);'],
  ['    if (cl) {\n', `    if (cl && grown) {
      let x = p + d * (dt * hz); let k = e.x + e.y; let dd = k * dt; let k2 = e.x * (1.0 - shine.kind[1].y * shine.kind[0].y) + e.y * (1.0 - shine.kind[4].y); let g2 = k2 * dt; let c1 = exp(-tc); let c2 = exp(-t2);
      let b = shine_sent(shine_arc(x), own, e, shine_toward(x, foot, hz, k), plain); let wa = c1 * mean_left(dd) * dt; let wb = c2 * mean_left(g2) * dt;
      out.light = add_(out.light, mul_(out.left, add_(mul_(sun, shine_ten(b.once_a * wa + b.once_b * wb)), shine_ten(b.many_a * wa + b.many_b * wb))));
      seen_at += vec2f(t + dt * hz, 1.0) * c1 * (1.0 - exp(-dd)); tc += dd; t2 += g2;
    } else if (cl) {
`],
  ['f * amb)))); tc += dd;', 'f * amb)))); tc += dd; t2 += dd;'],
  // Ground behind thin cloud: what the cloud turns only a little still comes through, spread, or its edges would be dark.
  ['  out.cloud = tc;', `  if (hit && plain < 1.0 && tc > t2 + 0.001 && t2 < 9.0) {
    let g = shine_field(shine_arc(o + d * t1) + vec3f(0.0, 0.0, 0.02)); let under = max(g.m[0] - 3.0 * (g.m[1] * own.x + g.m[2] * own.y + g.m[3] * own.z), vec4f(0.0));
    out.light = add_(out.light, by_(mul_(out.left, shine_ten(under)), (1.0 - plain) * (exp(-t2) - exp(-tc))));
  }
  out.cloud = tc;`],
])}\n${shine}`;
