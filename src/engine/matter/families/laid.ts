/** Made of pieces by somebody: laid stone, brick and tile, and sawn boards. */
import { add, bend, bumps, cells2, ease, flatOf, lineOf, lose, matterOf, mh, mix, mix4, mr, mul, oneOf, own, patches, seen, slot, wave3 } from '../laws';
import type { Family, V3 } from '../types';


/** Form 0: half over half, as brick; 1: courses of stones of many lengths; 2: straight over one another, as tiles; 3: rubble. Joints are substance 3. */
export const courses: Family = {
  id: 'courses',
  numbers: ['spread of shade', 'tilt of a face', 'worn border of a piece m', 'uneven outline m', 'longest bump m', 'share of pits', 'pit m'],
  wgsl: /* wgsl */`
fn mat_courses(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let l = max(r.piece.x, 1e-3);
  let h = max(r.piece.y, 1e-3);
  let joint = clamp(r.piece.w, 0.0, 0.4 * min(l, h));
  let f = shows(min(l, h), fp);
  let mean = one_of(r.share, 3u, 0.0, 0.0);
  // Area of the joints, of straight courses and of rubble.
  var gap = select(1.0 - (1.0 - joint / l) * (1.0 - joint / h), min(1.0, 1.9 * joint / min(l, h)), r.form == 3u);
  var made = mean;
  var grey = 1.0;
  var slope = vec3f(0.0);
  var own = vec3f(0.0);
  let bevel = clamp(r.own[2], 0.0, 0.3 * min(l, h));
  let deep = 0.7 * r.piece.z / max(r.piece.z + joint, 1e-5);
  if (f > 0.0) {
    var q = at.q;
    if (r.own[3] > 0.0) { let w = wave3(p * (2.2 / h), r.seed + 2u); q += w.xy * (0.4 * r.own[3]); }
    var id = 0u;
    var d = 0.0;
    var way = vec2f(0.0);
    if (r.form == 3u) {
      let k = cells2(q / vec2f(l, h), r.seed);
      id = k.id;
      d = k.edge * min(l, h);
      way = k.to.xy / max(length(k.to.xy), 1e-4);
    } else {
      let j = floor(q.y / h);
      let row = mh(i32(j), 5, 0, r.seed);
      var x = q.x / l;
      if (r.form == 0u) { x += 0.5 * (j - 2.0 * floor(0.5 * j)); }
      if (r.form == 1u) { x += mr(row, 0); }
      let i = floor(x + 0.5);
      var border = i;
      if (r.form == 1u) { border += 0.6 * (mr(mh(i32(i), i32(j), 1, r.seed), 0) - 0.5); }
      id = mh(select(i32(i), i32(i) - 1, x < border), i32(j), 2, r.seed);
      let dx = (x - border) * l;
      let y = q.y - j * h;
      let dy = select(y, y - h, y > 0.5 * h);
      if (abs(dx) < abs(dy)) { d = abs(dx); way = vec2f(sign(dx), 0.0); } else { d = abs(dy); way = vec2f(0.0, sign(dy)); }
    }
    gap = mix(gap, line_of(d, joint, fp), f);
    made = one_of(r.share, 3u, mr(id, 1), f);
    grey += r.own[0] * (2.0 * mr(id, 2) - 1.0) * f;
    own = vec3f(mr(id, 5), mr(id, 6), mr(id, 7));
    let worn = 0.8 * (1.0 - smoothstep(0.0, bevel + 0.5 * fp, d - 0.5 * joint)) * bevel / (bevel + 0.5 * fp + 1e-6);
    let lean = vec2f(mr(id, 3), mr(id, 4)) - 0.5;
    let s = way * worn + lean * (2.0 * r.own[1]);
    slope = (at.u * s.x + at.v * s.y) * f;
  }
  let pit = patches(p + own, max(r.own[6], 1e-3), r.own[5], fp, r.seed + 6u);
  // Each piece has a face of its own.
  let b = bumps(p + own * 3.0, r.relief, max(r.own[4], 1e-3), fp, r.seed + 9u);
  m.share = mix(made, slot(r, 3u), gap);
  m.n = bend(n, b.xyz + slope * (1.0 - gap));
  m.rough = lose(r.rough, b.w + (1.0 - f * f) * (0.667 * r.own[1] * r.own[1] + 0.5 * bevel / min(l, h)));
  m.shade = mix(grey, 1.0, gap) * (1.0 - 0.15 * pit);
  m.open = (1.0 - deep * gap) * (1.0 - 0.5 * pit);
  return m;
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), at = flatOf(p, n), l = Math.max(r.piece.length, 1e-3), h = Math.max(r.piece.height, 1e-3), least = Math.min(l, h), joint = Math.min(Math.max(r.piece.joint, 0), 0.4 * least), f = seen(least, fp);
    let gap = r.form === 3 ? Math.min(1, 1.9 * joint / least) : 1 - (1 - joint / l) * (1 - joint / h), made = oneOf(r.share, 3, 0, 0), grey = 1, slope: V3 = [0, 0, 0], self: V3 = [0, 0, 0];
    const bevel = Math.min(Math.max(own(r, 2), 0), 0.3 * least), deep = 0.7 * r.piece.depth / Math.max(r.piece.depth + joint, 1e-5);
    if (f > 0) {
      let [qx, qy] = at.q, id = 0, d = 0, way: [number, number] = [0, 0];
      if (own(r, 3) > 0) { const w = wave3(mul(p, 2.2 / h), r.seed + 2); qx += w[0] * 0.4 * own(r, 3); qy += w[1] * 0.4 * own(r, 3); }
      if (r.form === 3) { const k = cells2(qx / l, qy / h, r.seed), e = Math.max(Math.hypot(k.to[0], k.to[1]), 1e-4); id = k.id; d = k.edge * least; way = [k.to[0] / e, k.to[1] / e]; }
      else {
        const j = Math.floor(qy / h), x = qx / l + (r.form === 0 ? 0.5 * (j - 2 * Math.floor(0.5 * j)) : 0) + (r.form === 1 ? mr(mh(j, 5, 0, r.seed), 0) : 0), i = Math.floor(x + 0.5), border = i + (r.form === 1 ? 0.6 * (mr(mh(i, j, 1, r.seed), 0) - 0.5) : 0);
        id = mh(x < border ? i - 1 : i, j, 2, r.seed);
        const dx = (x - border) * l, y = qy - j * h, dy = y > 0.5 * h ? y - h : y;
        if (Math.abs(dx) < Math.abs(dy)) { d = Math.abs(dx); way = [Math.sign(dx), 0]; } else { d = Math.abs(dy); way = [0, Math.sign(dy)]; }
      }
      gap = mix(gap, lineOf(d, joint, fp), f); made = oneOf(r.share, 3, mr(id, 1), f); grey += own(r, 0) * (2 * mr(id, 2) - 1) * f; self = [mr(id, 5), mr(id, 6), mr(id, 7)];
      const worn = 0.8 * (1 - ease(0, bevel + 0.5 * fp, d - 0.5 * joint)) * bevel / (bevel + 0.5 * fp + 1e-6), s = way.map((w, k) => w * worn + (mr(id, 3 + k) - 0.5) * 2 * own(r, 1));
      slope = add(mul(at.u, s[0]! * f), at.v, s[1]! * f);
    }
    const pit = patches(add(p, self), Math.max(own(r, 6), 1e-3), own(r, 5), fp, r.seed + 6), b = bumps(add(p, self, 3), r.reliefM, Math.max(own(r, 4), 1e-3), fp, r.seed + 9);
    return { ...m, share: mix4(made, slot(r, 3), gap), n: bend(n, add([b[0], b[1], b[2]], slope, 1 - gap)), rough: lose(r.rough, b[3] + (1 - f * f) * (0.667 * own(r, 1) ** 2 + 0.5 * bevel / least)), shade: mix(grey, 1, gap) * (1 - 0.15 * pit), open: (1 - deep * gap) * (1 - 0.5 * pit) };
  },
};

/** Boards cut out of trunks: the rings are those of the tree, cut where the saw went. Form 0: boards lie level; 1: stand. Substances: early wood, late wood, knot, gap. */
export const sawn: Family = {
  id: 'sawn',
  numbers: ['ring m', 'spread of shade', 'tilt of a board', 'fibre m', 'slope of fibres', 'share of knots', 'knot m'],
  wgsl: /* wgsl */`
fn mat_sawn(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let stands = r.form == 1u;
  let q = select(at.q, at.q.yx, stands);
  let l = max(r.piece.x, 1e-2);
  let h = max(r.piece.y, 1e-3);
  let joint = clamp(r.piece.w, 0.0, 0.3 * h);
  let fh = shows(h, fp);
  let ring = max(r.own[0], 2e-4);
  let j = floor(q.y / h);
  let row = mh(i32(j), 5, 0, r.seed);
  let x = q.x / l + mr(row, 0);
  let i = floor(x);
  let id = mh(i32(i), i32(j), 2, r.seed);
  let y = q.y - j * h;
  let ends = min(x - i, 1.0 - x + i) * l;
  let gap = mix(min(1.0, joint / h), max(line_of(min(y, h - y), joint, fp), line_of(ends, joint, fp)), fh);
  // Where this board lay in its trunk, m from the heart.
  let heart = vec2f((mr(id, 1) - 0.5) * 2.4 * h, (0.15 + 1.3 * mr(id, 2)) * h);
  var late = 0.225;
  let years = r.ages.y * sqrt(clamp(c.age, 0.0, 1.0));
  var ridge = 0.0;
  var knot = clamp(r.own[5], 0.0, 0.5);
  let fk = shows(r.own[6], fp);
  let own = vec3f(f32(id & 1023u) * 0.37, 0.0, 0.0);
  if (fk > 0.0 && knot > 0.0) { knot = patches(vec3f(q.x * 0.6, q.y, 0.0) + own, r.own[6], knot, fp, r.seed + 4u); }
  // Seen along the board a ring is as wide as the saw cut it aslant.
  let slant = heart - vec2f(y - 0.5 * h, 0.0);
  let f = shows(ring * min(length(slant) / max(abs(slant.x), 1e-5), 12.0), fp);
  if (f > 0.0) {
    let sway = wave3(vec3f(q.x * 1.4, q.y * 6.0, 0.0) + own, r.seed + 1u).w;
    let d = length(vec2f(y - 0.5 * h, 0.0) - heart) + sway * 0.012 + knot * r.own[6] * 0.5;
    let t = d / ring;
    let phase = t - floor(t);
    late = mix(late, smoothstep(0.55, 0.95, phase) * (1.0 - smoothstep(0.95, 1.0, phase)), f);
    ridge = 0.5 * years * f * sin(6.2831853 * phase) * sign(-slant.x);
  }
  let wood = mix(mix(slot(r, 0u), slot(r, 1u), late), slot(r, 2u), knot);
  m.share = mix(wood, slot(r, 3u), gap);
  let fibre = max(r.own[3], 1e-4);
  let ff = shows(fibre, fp);
  var g = vec2f(0.0);
  if (ff > 0.0) { g.y = wave3(vec3f(q.x / (30.0 * fibre), q.y / fibre, 0.0) + own, r.seed + 3u).y * r.own[4] * ff; }
  g.y += ridge + 2.0 * r.own[2] * (mr(id, 4) - 0.5) * fh;
  let s = select(g, g.yx, stands);
  let b = bumps(p, r.relief, 0.3, fp, r.seed + 9u);
  m.n = bend(n, b.xyz + (at.u * s.x + at.v * s.y) * (1.0 - gap));
  m.rough = lose(r.rough, b.w + (1.0 - ff * ff) * 0.59 * r.own[4] * r.own[4] + (1.0 - fh * fh) * 0.333 * r.own[2] * r.own[2] + 0.125 * years * years * (1.0 - f * f));
  m.shade = 1.0 + r.own[1] * (2.0 * mr(id, 3) - 1.0) * fh * (1.0 - gap);
  // Weather takes the soft early wood first: late wood stands proud.
  let sunk = 0.45 * years * (1.0 - late);
  m.open = (1.0 - 0.85 * gap) * (1.0 - sunk);
  m.shade *= 1.0 - 0.5 * sunk;
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n), at = flatOf(p, n), stands = r.form === 1, q = stands ? [at.q[1], at.q[0]] as const : at.q, l = Math.max(r.piece.length, 1e-2), h = Math.max(r.piece.height, 1e-3), joint = Math.min(Math.max(r.piece.joint, 0), 0.3 * h), fh = seen(h, fp), ring = Math.max(own(r, 0), 2e-4);
    const j = Math.floor(q[1] / h), x = q[0] / l + mr(mh(j, 5, 0, r.seed), 0), i = Math.floor(x), id = mh(i, j, 2, r.seed), y = q[1] - j * h, ends = Math.min(x - i, 1 - x + i) * l;
    const gap = mix(Math.min(1, joint / h), Math.max(lineOf(Math.min(y, h - y), joint, fp), lineOf(ends, joint, fp)), fh), self = (id & 1023) * 0.37;
    const years = r.answers.time * Math.sqrt(Math.min(Math.max(c.age, 0), 1));
    let ridge = 0, late = 0.225, knot = Math.min(Math.max(own(r, 5), 0), 0.5);
    if (seen(own(r, 6), fp) > 0 && knot > 0) knot = patches([q[0] * 0.6 + self, q[1], 0], own(r, 6), knot, fp, r.seed + 4);
    const hx = (mr(id, 1) - 0.5) * 2.4 * h - y + 0.5 * h, hy = (0.15 + 1.3 * mr(id, 2)) * h, f = seen(ring * Math.min(Math.hypot(hx, hy) / Math.max(Math.abs(hx), 1e-5), 12), fp);
    if (f > 0) {
      const sway = wave3([q[0] * 1.4 + self, q[1] * 6, 0], r.seed + 1)[3], d = Math.hypot(hx, hy) + sway * 0.012 + knot * own(r, 6) * 0.5, phase = d / ring - Math.floor(d / ring);
      late = mix(late, ease(0.55, 0.95, phase) * (1 - ease(0.95, 1, phase)), f); ridge = 0.5 * years * f * Math.sin(6.2831853 * phase) * Math.sign(-hx);
    }
    const fibre = Math.max(own(r, 3), 1e-4), ff = seen(fibre, fp), across = (ff > 0 ? wave3([q[0] / (30 * fibre) + self, q[1] / fibre, 0], r.seed + 3)[1] * own(r, 4) * ff : 0) + ridge + 2 * own(r, 2) * (mr(id, 4) - 0.5) * fh, b = bumps(p, r.reliefM, 0.3, fp, r.seed + 9), sunk = 0.45 * years * (1 - late);
    return { ...m, share: mix4(mix4(mix4(slot(r, 0), slot(r, 1), late), slot(r, 2), knot), slot(r, 3), gap), n: bend(n, add([b[0], b[1], b[2]], stands ? at.u : at.v, across * (1 - gap))), rough: lose(r.rough, b[3] + (1 - ff * ff) * 0.59 * own(r, 4) ** 2 + (1 - fh * fh) * 0.333 * own(r, 2) ** 2 + 0.125 * years * years * (1 - f * f)), shade: (1 + own(r, 1) * (2 * mr(id, 3) - 1) * fh * (1 - gap)) * (1 - 0.5 * sunk), open: (1 - 0.85 * gap) * (1 - sunk) };
  },
};
