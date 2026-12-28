import { bend, bumps, cells2, ease, flatOf, lose, matterOf, mix, materialRandom, mul, add, oneOf, own, pastLine, seen, slot, sum4, wave3, type Vector4 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';

export const grains: Family = {
  id: 'grains',
  numbers: ['next size over this', 'round 0 to 1', 'share of places with a piece', 'spread of shade', 'ripple length m', 'ripple height m', 'longest bump m'],
  wgsl: /* wgsl */`
// A piece whose middle lies at \`to\`: how far the point is from it, how far it reaches that way, and the way out.
fn stone_at(id: u32, to2: vec2f, round: f32) -> vec4f {
  let turn = 6.2831853 * mr(id, 0);
  let t = vec2f(cos(turn), sin(turn));
  // Longer one way, of the same area.
  let to = vec2f(dot(to2, t) * 0.86, dot(to2, vec2f(-t.y, t.x)) * 1.163);
  let d = length(to);
  let side = 1.2566371;
  let a = atan2(to.y, to.x) + 3.1415927;
  let sharp = 1.149 * 0.809017 / cos(a - side * floor(a / side) - 0.5 * side);
  return vec4f(d, (0.3 + 0.18 * mr(id, 1)) * mix(sharp, 1.0, round), (t * to.x * 0.86 + vec2f(-t.y, t.x) * to.y * 1.163) / max(d, 1e-4));
}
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
    var cover = 0.456 * many;
    var made = mean;
    var grey = 1.0;
    var free = 0.83;
    var slope = vec3f(0.0);
    var hides = 1.0 - 0.2 * many;
    if (f > 0.0) {
      let k = cells2(at.q / s + f32(i) * 7.7, r.seed + i);
      // Of the two nearest pieces that reach here the one that lies higher is seen, whole: no piece is cut by its neighbour.
      let one = stone_at(k.id, k.to.xy, round);
      let two = stone_at(k.id2, k.to2.xy, round);
      let reaches = two.x < two.y && mr(k.id2, 2) < many;
      let second = reaches && (one.x >= one.y || mr(k.id, 2) >= many || mr(k.id2, 7) > mr(k.id, 7));
      let id = select(k.id, k.id2, second);
      let a = select(one, two, second);
      let d = a.x;
      let reach = a.y;
      let there = select(0.0, 1.0, mr(id, 2) < many);
      let x = min(d / reach, 1.0);
      let away = a.zw;
      let tilt = 1.6 * thick * (vec2f(mr(id, 3), mr(id, 4)) - 0.5);
      let rise = away * (thick * mix(2.0 * smoothstep(0.72, 0.9, x), x / reach, round)) + tilt * (1.0 - round);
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
      let a = 6.2831853 * (at.q.x / r.own[4] + 0.9 * wave3(vec3f(at.q / (5.0 * r.own[4]), 0.0), r.seed + 20u).w + 0.35 * wave3(vec3f(at.q / (1.7 * r.own[4]), 0.0), r.seed + 21u).w);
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
    let share: Vector4 = [0, 0, 0, 0], g: Vector3 = [0, 0, 0], lost = 0, shade = 0, open = 0, left = 1, under = 1, s = whole;
    for (let i = 0; i < 3; i++) {
      const f = seen(s, fp);
      let cover = 0.456 * many, made = mean, grey = 1, free = 0.83, slope: Vector3 = [0, 0, 0], hides = 1 - 0.2 * many;
      if (f > 0) {
        const k = cells2(at.q[0] / s + i * 7.7, at.q[1] / s + i * 7.7, r.seed + i), one = stoneAt(k.id, k.to, round), two = stoneAt(k.id2, k.to2, round);
        const second = two.d < two.reach && materialRandom(k.id2, 2) < many && (one.d >= one.reach || materialRandom(k.id, 2) >= many || materialRandom(k.id2, 7) > materialRandom(k.id, 7)), id = second ? k.id2 : k.id, { d, reach, out } = second ? two : one, there = +(materialRandom(id, 2) < many), x = Math.min(d / reach, 1);
        const by = thick * mix(2 * ease(0.72, 0.9, x), x / reach, round), rise = [0, 1].map(j => out[j]! * by + 1.6 * thick * (materialRandom(id, 3 + j) - 0.5) * (1 - round));
        slope = add(mul(at.u, rise[0]! * f), at.v, rise[1]! * f);
        cover = mix(cover, there * pastLine((reach - d) * s, fp), f); made = oneOf(r.share, 3, materialRandom(id, 5), f); grey = 1 + own(r, 3) * (2 * materialRandom(id, 6) - 1) * f;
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
      if (f > 0) { const a = 6.2831853 * (at.q[0] / long + 0.9 * wave3([at.q[0] / (5 * long), at.q[1] / (5 * long), 0], r.seed + 20)[3] + 0.35 * wave3([at.q[0] / (1.7 * long), at.q[1] / (1.7 * long), 0], r.seed + 21)[3]); g = add(g, at.u, steep * f * (Math.cos(a) + 0.35 * Math.cos(2 * a)) * left); }
      lost += (1 - f * f) * 0.56 * steep * steep;
    }
    return { ...m, share, n: bend(n, g), rough: lose(r.rough, lost), shade, open };
  },
};

function stoneAt(id: number, to: Vector3, round: number): { d: number; reach: number; out: [number, number] } {
  const turn = 6.2831853 * materialRandom(id, 0), c = Math.cos(turn), s = Math.sin(turn), x = (to[0] * c + to[1] * s) * 0.86, y = (to[1] * c - to[0] * s) * 1.163, d = Math.hypot(x, y), side = 1.2566371, a = Math.atan2(y, x) + 3.1415927, e = Math.max(d, 1e-4);
  return { d, reach: (0.3 + 0.18 * materialRandom(id, 1)) * mix(1.149 * 0.809017 / Math.cos(a - side * Math.floor(a / side) - 0.5 * side), 1, round), out: [(c * x * 0.86 - s * y * 1.163) / e, (s * x * 0.86 + c * y * 1.163) / e] };
}
