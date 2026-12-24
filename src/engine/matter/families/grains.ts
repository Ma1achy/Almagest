/** Loose pieces lying on finer ones: shingle, scree, gravel, sand, soil. Three sizes, the large on top; what is left between them is substance 3. */
import { bend, bumps, cells2, ease, flatOf, lose, matterOf, mix, mr, mul, add, oneOf, own, pastLine, seen, slot, sum4, wave3, type V4 } from '../laws';
import type { Family, V3 } from '../types';

export const grains: Family = {
  id: 'grains',
  numbers: ['next size over this', 'round 0 to 1', 'share of places with a piece', 'spread of shade', 'ripple length m', 'ripple height m', 'longest bump m'],
  wgsl: /* wgsl */`
fn mat_grains(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let whole = max(r.piece.x, 1e-4);
  let thick = clamp(r.piece.y / whole, 0.0, 1.0);
  let round = clamp(r.own[1], 0.0, 1.0);
  let many = clamp(r.own[2], 0.0, 1.0);
  let mean = one_of(r.share, 3u, 0.0, 0.0);
  var share = vec4f(0.0);
  var g = vec3f(0.0);
  var lost = 0.0;
  var shade = 0.0;
  var open = 0.0;
  var left = 1.0;
  var under = 1.0;
  var s = whole;
  for (var i = 0u; i < 3u; i++) {
    let f = shows(s, fp);
    var cover = 0.448 * many;
    var made = mean;
    var grey = 1.0;
    var free = 0.83;
    var slope = vec3f(0.0);
    var hides = 1.0 - 0.17 * many;
    if (f > 0.0) {
      let k = cells2(at.q / s + f32(i) * 7.7, r.seed + i);
      let id = k.id;
      let turn = 6.2831853 * mr(id, 0);
      let t = vec2f(cos(turn), sin(turn));
      // Longer one way, of the same area.
      let to = vec2f(dot(k.to.xy, t) * 0.86, dot(k.to.xy, vec2f(-t.y, t.x)) * 1.163);
      let d = length(to);
      let side = 1.2566371;
      let a = atan2(to.y, to.x) + 3.1415927;
      let sharp = 1.149 * 0.809017 / cos(a - side * floor(a / side) - 0.5 * side);
      let reach = (0.3 + 0.18 * mr(id, 1)) * mix(sharp, 1.0, round);
      let there = select(0.0, 1.0, mr(id, 2) < many);
      let x = min(d / reach, 1.0);
      let out = (t * to.x * 0.86 + vec2f(-t.y, t.x) * to.y * 1.163) / max(d, 1e-4);
      let tilt = 1.6 * thick * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
      let rise = out * (thick * mix(2.0 * smoothstep(0.72, 0.9, x), x / reach, round)) + tilt * (1.0 - round);
      slope = (at.u * rise.x + at.v * rise.y) * f;
      cover = mix(cover, there * past_line((reach - d) * s, fp), f);
      made = one_of(r.share, 3u, mr(id, 5), f);
      grey = 1.0 + r.own[3] * (2.0 * mr(id, 6) - 1.0) * f;
      free = mix(free, 1.0 - 0.5 * x * x * x * x, f);
      hides = mix(hides, 1.0 - 0.6 * there * exp(-max(d - reach, 0.0) * 8.0), f);
    }
    let w = left * cover;
    share += w * made;
    g += w * slope;
    lost += w * (1.0 - f * f) * thick * thick * mix(1.9, 2.6, round);
    shade += w * grey;
    open += w * free * under;
    left *= 1.0 - cover;
    under *= hides;
    s *= clamp(r.own[0], 0.05, 0.9);
  }
  share += left * slot(r, 3u);
  shade += left;
  open += left * under;
  let b = bumps(p, r.relief, max(r.own[6], 1e-3), fp, r.seed + 9u);
  lost += b.w;
  g += b.xyz;
  if (r.own[4] > 0.0 && r.own[5] > 0.0) {
    // Ripples: crests that bend and end, steeper on the lee side.
    let steep = 3.1415927 * r.own[5] / r.own[4];
    let f = shows(r.own[4], fp);
    if (f > 0.0) {
      let a = 6.2831853 * (at.q.x / r.own[4] + 0.9 * wave3(vec3f(at.q / (5.0 * r.own[4]), 0.0), r.seed + 20u).w);
      g += at.u * (steep * f * (cos(a) + 0.35 * cos(2.0 * a)) * left);
    }
    lost += (1.0 - f * f) * 0.56 * steep * steep;
  }
  m.share = share;
  m.n = bend(n, g);
  m.rough = lose(r.rough, lost);
  m.shade = shade;
  m.open = open;
  return m;
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), at = flatOf(p, n), whole = Math.max(r.piece.length, 1e-4), sat = (x: number) => Math.min(Math.max(x, 0), 1), thick = sat(r.piece.height / whole), round = sat(own(r, 1)), many = sat(own(r, 2)), mean = oneOf(r.share, 3, 0, 0);
    let share: V4 = [0, 0, 0, 0], g: V3 = [0, 0, 0], lost = 0, shade = 0, open = 0, left = 1, under = 1, s = whole;
    for (let i = 0; i < 3; i++) {
      const f = seen(s, fp);
      let cover = 0.448 * many, made = mean, grey = 1, free = 0.83, slope: V3 = [0, 0, 0], hides = 1 - 0.17 * many;
      if (f > 0) {
        const k = cells2(at.q[0] / s + i * 7.7, at.q[1] / s + i * 7.7, r.seed + i), turn = 6.2831853 * mr(k.id, 0), t = [Math.cos(turn), Math.sin(turn)] as const;
        const x0 = (k.to[0] * t[0] + k.to[1] * t[1]) * 0.86, y0 = (k.to[1] * t[0] - k.to[0] * t[1]) * 1.163, d = Math.hypot(x0, y0), side = 1.2566371, a = Math.atan2(y0, x0) + 3.1415927;
        const sharp = 1.149 * 0.809017 / Math.cos(a - side * Math.floor(a / side) - 0.5 * side), reach = (0.3 + 0.18 * mr(k.id, 1)) * mix(sharp, 1, round), there = +(mr(k.id, 2) < many), x = Math.min(d / reach, 1), e = Math.max(d, 1e-4);
        const by = thick * mix(2 * ease(0.72, 0.9, x), x / reach, round), rise = [0, 1].map(j => (j ? t[1] * x0 * 0.86 + t[0] * y0 * 1.163 : t[0] * x0 * 0.86 - t[1] * y0 * 1.163) / e * by + 1.6 * thick * (mr(k.id, 3 + j) - 0.5) * (1 - round));
        slope = add(mul(at.u, rise[0]! * f), at.v, rise[1]! * f);
        cover = mix(cover, there * pastLine((reach - d) * s, fp), f); made = oneOf(r.share, 3, mr(k.id, 5), f); grey = 1 + own(r, 3) * (2 * mr(k.id, 6) - 1) * f;
        free = mix(free, 1 - 0.5 * x ** 4, f); hides = mix(hides, 1 - 0.6 * there * Math.exp(-Math.max(d - reach, 0) * 8), f);
      }
      const w = left * cover;
      share = sum4(share, made, w); g = add(g, slope, w); lost += w * (1 - f * f) * thick * thick * mix(1.9, 2.6, round); shade += w * grey; open += w * free * under;
      left *= 1 - cover; under *= hides; s *= Math.min(Math.max(own(r, 0), 0.05), 0.9);
    }
    share = sum4(share, slot(r, 3), left); shade += left; open += left * under;
    const b = bumps(p, r.reliefM, Math.max(own(r, 6), 1e-3), fp, r.seed + 9), long = own(r, 4);
    lost += b[3]; g = add(g, [b[0], b[1], b[2]]);
    if (long > 0 && own(r, 5) > 0) {
      const steep = 3.1415927 * own(r, 5) / long, f = seen(long, fp);
      if (f > 0) { const a = 6.2831853 * (at.q[0] / long + 0.9 * wave3([at.q[0] / (5 * long), at.q[1] / (5 * long), 0], r.seed + 20)[3]); g = add(g, at.u, steep * f * (Math.cos(a) + 0.35 * Math.cos(2 * a)) * left); }
      lost += (1 - f * f) * 0.56 * steep * steep;
    }
    return { ...m, share, n: bend(n, g), rough: lose(r.rough, lost), shade, open };
  },
};
