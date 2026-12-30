import { add, bend, bumps, cells2, ease, flatOf, lineOf, lose, matterOf, materialHash, mix, mix4, materialRandom, mul, oneOf, own, patches, seen, slot, wave3 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';


export const courses: Family = {
  id: 'courses',
  numbers: ['spread of shade', 'tilt of a face', 'worn border of a piece m', 'uneven outline m', 'longest bump m', 'share of pits', 'pit m', 'upturn at shrinking edges'],
  wgsl: /* wgsl */`
fn mat_courses(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let pieces = repeatLayer(r, 0u);
  var section: Section;
  let scattered = select(r.form == 3u, pieces.pattern == 0.0, pieces.spacingM > 0.0);
  let l = max(r.piece.x, 1e-3);
  let h = max(r.piece.y, 1e-3);
  let joint = clamp(r.piece.w, 0.0, 0.4 * min(l, h));
  let f = shows(min(l, h), fp);
  let area = select(f, grainVisible(sqrt(l * h), fp), pieces.spacingM > 0.0);
  let mean = one_of(r.share, 3u, 0.0, 0.0);
  // Area of the joints, of straight courses and of rubble.
  var gap = select(1.0 - (1.0 - joint / l) * (1.0 - joint / h), min(1.0, 1.9 * joint / min(l, h)), scattered);
  var made = mean;
  var grey = 1.0;
  var slope = vec3f(0.0);
  var own = vec3f(0.0);
  var extraRough = r.rough;
  let bevel = clamp(r.own[2], 0.0, 0.3 * min(l, h));
  let deep = 0.7 * r.piece.z / max(r.piece.z + joint, 1e-5);
  if (area > 0.0) {
    var q = at.q;
    if (r.own[3] > 0.0) { let w = wave3(p * (2.2 / h), r.seed + 2u); q += w.xy * ((1.0 - pieces.regularity) * 0.4 * r.own[3]); }
    var id = 0u;
    var d = 0.0;
    var worn = vec2f(0.0);
    let ease_in = bevel + 0.5 * fp;
    let round = 0.8 * bevel / (ease_in + 1e-6);
    if (scattered) {
      let k = cells2(q / vec2f(l, h), r.seed);
      id = k.id;
      d = k.edge * min(l, h);
      worn = k.to.xy / max(length(k.to.xy), 1e-4) * (round * (1.0 - smoothstep(0.0, ease_in, d - 0.5 * joint)));
    } else {
      let j = floor(q.y / h);
      let row = mh(i32(j), 5, 0, r.seed);
      var x = q.x / l;
      if (r.form == 0u) { x += 0.5 * (j - 2.0 * floor(0.5 * j)); }
      if (r.form == 1u) { x += (1.0 - pieces.regularity) * mr(row, 0); }
      let i = floor(x + 0.5);
      var border = i;
      if (r.form == 1u) { border += select(0.6, pieces.sizeSpread * (1.0 - pieces.regularity), pieces.spacingM > 0.0) * (mr(mh(i32(i), i32(j), 1, r.seed), 0) - 0.5); }
      id = mh(select(i32(i), i32(i) - 1, x < border), i32(j), 2, r.seed);
      let dx = (x - border) * l;
      let y = q.y - j * h;
      let dy = select(y, y - h, y > 0.5 * h);
      d = min(abs(dx), abs(dy));
      worn = vec2f(sign(dx), sign(dy)) * (round * (1.0 - smoothstep(vec2f(0.0), vec2f(ease_in), abs(vec2f(dx, dy)) - 0.5 * joint)));
    }
    gap = mix(gap, line_of(d, joint, fp), f);
    if (r.layers > 0u && bevel > 0.0) {
      // source: integral of the smoothstep edge bevel. Shrinkage lifts the edges of drying plates.
      let t = clamp((d - 0.5 * joint) / ease_in, 0.0, 1.0);
      let lip = 1.0 - 2.0 * r.own[7];
      heightM -= lip * (1.0 - gap) * round * ease_in * (0.5 - t + t*t*t*(1.0 - 0.5*t)) * f;
      worn *= lip;
    }
    made = one_of(r.share, 3u, mr(id, 1), area);
    let mineral = one_of(r.share, 3u, mr(id, 1), 1.0);
    let parent = parentRock(r, mineral);
    section = Section(parent, id, (1.0 - gap) * area, mineral, p - n * gap * r.piece.z, min(l, h), c.age * r.ages.x, 0.0);
    let cSpread = select(r.own[0], pieces.colourSpread, pieces.spacingM > 0.0);
    grey += cSpread * (2.0 * mr(id, 2) - 1.0) * f;
    own = vec3f(mr(id, 5), mr(id, 6), mr(id, 7));
    let lean = vec2f(mr(id, 3), mr(id, 4)) - 0.5;
    let s = worn + lean * (2.0 * r.own[1]);
    slope = (at.u * s.x + at.v * s.y) * f;
    if (r.layers > 0u && !heightOnly) {
      if (scattered && r.own[7] > 0.5) {
        // source: secondary hairline desiccation fractures and silty crust tone inside drying mud plates
        let subM = 0.44 * min(l, h);
        let subSeen = shows(subM, fp);
        if (subSeen > 0.0) {
          let sub = cells2(q / (0.44 * vec2f(l, h)), r.seed + 19u);
          let hair = line_of(sub.edge * subM, 0.25 * joint, fp) * subSeen * (1.0 - gap);
          slope -= (at.u * sub.to.x + at.v * sub.to.y) * (0.65 * hair);
          grey *= 1.0 - 0.32 * hair + 0.08 * (mr(sub.id, 0) - 0.5) * subSeen * (1.0 - gap);
        }
      } else if (scattered && r.piece.z == 0.0 && bevel > 0.05) {
        // source: crusty crystalline evaporative salt ridges along polygon rims
        let rimBand = (1.0 - smoothstep(0.0, 1.4 * bevel, d - 0.5 * joint)) * f;
        let crustM = 0.03 * min(l, h);
        let crustSeen = shows(crustM, fp);
        if (crustSeen > 0.0 && rimBand > 0.02) {
          let cr = wave3(p / crustM, r.seed + 21u);
          slope += cr.xyz * (0.38 * rimBand * crustSeen);
          if (cr.w > 0.35) {
            surfaceOptics.glint = max(surfaceOptics.glint, 0.65 * rimBand * crustSeen);
            surfaceOptics.glintRough = 0.05;
            surfaceOptics.glintN = normalize(n + cr.xyz * 1.4);
          }
        }
      } else if (!scattered && cSpread > 0.05) {
        // source: kiln firing mottling on brick and cut masonry plus crown traffic polish on domed cobbles
        let mottleM = 0.55 * min(l, h);
        let ms = shows(mottleM, fp);
        if (ms > 0.0) {
          let mt = wave3((p + own * 2.0) / mottleM, r.seed + 22u).w;
          grey += 0.38 * cSpread * mt * ms * (1.0 - gap);
        }
        if (r.form == 1u && bevel >= 0.025) {
          let crown = smoothstep(0.0, 1.5 * bevel, d - 0.5 * joint) * f * (1.0 - gap);
          extraRough = mix_rough(extraRough, 0.22, 0.45 * crown * clamp(c.age, 0.2, 1.0));
        }
      }
      if (gap > 0.15 && joint > 0.002) {
        let gritM = 0.25 * joint;
        let gs = shows(gritM, fp);
        if (gs > 0.0) { slope += wave3(p / gritM, r.seed + 23u).xyz * (0.28 * gs * gap); }
      }
    }
  }
  let pore = patches_of(p + own, max(r.own[6], 1e-3), r.own[5], 0.03, fp, r.seed + 6u);
  let pit = pore.w;
  // Each piece has a face of its own.
  let b = bumps(p + own * 3.0, r.relief, max(r.own[4], 1e-3), fp, r.seed + 9u);
  heightM -= gap * r.piece.z;
  if (pit > 0.0 && r.own[6] > 0.0) {
    // source: opening at the face of a pore, limited by the rim width from patches_of and local wear
    let rimM = 0.03 * r.own[6];
    let brokenFace = wave3((p + own) / r.own[6], r.seed + 7u).w;
    let depthM = min(r.relief, rimM) * smoothstep(-1.0, 1.0, brokenFace);
    heightM -= (1.0 - gap) * pit * depthM;
    if (r.layers > 0u) { slope -= pore.xyz * (depthM / rimM); }
  }
  m.share = mix(made, slot(r, 3u), gap);
  m.n = bend(n, b.xyz + slope * (1.0 - gap));
  m.rough = lose(extraRough, b.w + (1.0 - f * f) * (0.667 * r.own[1] * r.own[1] + 0.5 * bevel / min(l, h)));
  m.shade = mix(grey, 1.0, gap) * (1.0 - 0.15 * pit);
  m.open = (1.0 - deep * gap) * (1.0 - 0.5 * pit);
  return throughRock(section, m, at, n, fp, c);
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), at = flatOf(p, n), l = Math.max(r.piece.length, 1e-3), h = Math.max(r.piece.height, 1e-3), least = Math.min(l, h), joint = Math.min(Math.max(r.piece.joint, 0), 0.4 * least), f = seen(least, fp);
    let gap = r.form === 3 ? Math.min(1, 1.9 * joint / least) : 1 - (1 - joint / l) * (1 - joint / h), made = oneOf(r.share, 3, 0, 0), grey = 1, slope: Vector3 = [0, 0, 0], self: Vector3 = [0, 0, 0];
    const bevel = Math.min(Math.max(own(r, 2), 0), 0.3 * least), deep = 0.7 * r.piece.depth / Math.max(r.piece.depth + joint, 1e-5);
    if (f > 0) {
      let [qx, qy] = at.q, id = 0, d = 0, worn: [number, number] = [0, 0];
      const easeIn = bevel + 0.5 * fp, round = 0.8 * bevel / (easeIn + 1e-6), by = (x: number) => round * (1 - ease(0, easeIn, x - 0.5 * joint));
      if (own(r, 3) > 0) { const w = wave3(mul(p, 2.2 / h), r.seed + 2); qx += w[0] * 0.4 * own(r, 3); qy += w[1] * 0.4 * own(r, 3); }
      if (r.form === 3) { const k = cells2(qx / l, qy / h, r.seed), e = Math.max(Math.hypot(k.to[0], k.to[1]), 1e-4); id = k.id; d = k.edge * least; worn = [k.to[0] / e * by(d), k.to[1] / e * by(d)]; }
      else {
        const j = Math.floor(qy / h), x = qx / l + (r.form === 0 ? 0.5 * (j - 2 * Math.floor(0.5 * j)) : 0) + (r.form === 1 ? materialRandom(materialHash(j, 5, 0, r.seed), 0) : 0), i = Math.floor(x + 0.5), border = i + (r.form === 1 ? 0.6 * (materialRandom(materialHash(i, j, 1, r.seed), 0) - 0.5) : 0);
        id = materialHash(x < border ? i - 1 : i, j, 2, r.seed);
        const dx = (x - border) * l, y = qy - j * h, dy = y > 0.5 * h ? y - h : y;
        d = Math.min(Math.abs(dx), Math.abs(dy)); worn = [Math.sign(dx) * by(Math.abs(dx)), Math.sign(dy) * by(Math.abs(dy))];
      }
      gap = mix(gap, lineOf(d, joint, fp), f); made = oneOf(r.share, 3, materialRandom(id, 1), f); grey += own(r, 0) * (2 * materialRandom(id, 2) - 1) * f; self = [materialRandom(id, 5), materialRandom(id, 6), materialRandom(id, 7)];
      const s = worn.map((w, k) => w + (materialRandom(id, 3 + k) - 0.5) * 2 * own(r, 1));
      slope = add(mul(at.u, s[0]! * f), at.v, s[1]! * f);
    }
    const pit = patches(add(p, self), Math.max(own(r, 6), 1e-3), own(r, 5), fp, r.seed + 6), b = bumps(add(p, self, 3), r.reliefM, Math.max(own(r, 4), 1e-3), fp, r.seed + 9);
    return { ...m, share: mix4(made, slot(r, 3), gap), n: bend(n, add([b[0], b[1], b[2]], slope, 1 - gap)), rough: lose(r.rough, b[3] + (1 - f * f) * (0.667 * own(r, 1) ** 2 + 0.5 * bevel / least)), shade: mix(grey, 1, gap) * (1 - 0.15 * pit), open: (1 - deep * gap) * (1 - 0.5 * pit) };
  },
};

export const sawn: Family = {
  id: 'sawn',
  numbers: ['ring m', 'spread of shade', 'tilt of a board', 'fibre m', 'slope of fibres', 'share of places with a knot', 'knot m'],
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
  var knot = 0.0;
  let fk = shows(r.own[6], fp);
  let own = vec3f(f32(id & 1023u) * 0.37, 0.0, 0.0);
  let many = clamp(r.own[5], 0.0, 1.0);
  knot = 0.0172 * many;
  var bulge = 0.0;
  if (fk > 0.0 && many > 0.0) {
    // A knot is a branch cut across: rings bend round it.
    let k = cells2(vec2f(q.x * 0.35, q.y) / (8.0 * r.own[6]) + own.x, r.seed + 4u);
    let far = length(vec2f(k.to.x / 0.35, k.to.y * 1.2)) * 8.0 / (0.6 + 0.7 * mr(k.id, 1));
    let there = select(0.0, 1.0, mr(k.id, 0) < many);
    knot = mix(knot, there * (1.0 - smoothstep(0.85, 1.1, far)), fk);
    bulge = there * exp(-0.35 * far * far) * r.own[6];
  }
  // Seen along the board a ring is as wide as the saw cut it aslant.
  let slant = heart - vec2f(y - 0.5 * h, 0.0);
  let along = select(at.u, at.v, stands);
  let across = select(at.v, at.u, stands);
  var f = 0.0;
  var gradient = vec2f(0.0);
  var grainShade = 0.0;
  if (shows(ring * 12.0, fp) > 0.0) {
    let annual = wave3(vec3f(q.x * 1.4 + own.x, q.y * 6.0, 0.0), r.seed + 1u);
    let radial = -slant.x / max(length(slant), 1e-6);
    // source: the gradient of radius on the saw plane, including the curvature of the trunk and variation in annual growth
    let rings = wave3(vec3f(length(slant) / ring, 0, 0), id);
    let spread = repeatLayer(r, 0u).sizeSpread;
    gradient = vec2f(0.0, radial * (1.0 + spread * rings.x)) + 0.012 * annual.xy * vec2f(1.4, 6.0);
    let acrossM = pixelSpanM(along * gradient.x + across * gradient.y, fp);
    f = shows(ring * min(length(slant) / max(abs(slant.x), 1e-5), 12.0), fp);
    if (r.layers > 0u) { f = shows(ring, max(acrossM, fp / 12.0)); }
    let d = length(slant) + annual.w * 0.012 + bulge + spread * ring * rings.w;
    if (f > 0.0) {
      let t = d / ring;
      let phase = t - floor(t);
      late = mix(late, smoothstep(0.55, 0.95, phase) * (1.0 - smoothstep(0.95, 1.0, phase)), f);
      heightM -= (1.0 - gap) * 0.5 * years * f * ring * cos(6.2831853 * phase) / 6.2831853;
      ridge = 0.5 * years * f * sin(6.2831853 * phase) * sign(-slant.x);
      if (r.layers > 0u && !heightOnly) {
        grainShade += 0.14 * sin(6.2831853 * phase) * f;
      }
    }
    if (r.layers > 0u && !heightOnly) {
      // source: multi-year heartwood growth bands remain visible across cathedral arches at middle distance
      let bandM = 3.2 * ring;
      let fb = shows(bandM, max(acrossM, fp / 12.0));
      if (fb > 0.0) {
        let bandWave = sin(6.2831853 * (d / bandM)) * 0.65 + 0.35 * annual.w;
        grainShade += 0.16 * bandWave * fb;
      }
    }
  }
  let wood = mix(mix(slot(r, 0u), slot(r, 1u), late), slot(r, 2u), knot);
  m.share = mix(wood, slot(r, 3u), gap);
  let fibre = max(r.own[3], 1e-4);
  let ff = shows(fibre, pixelSpanM(across, fp));
  var g = vec2f(0.0);
  if (ff > 0.0) {
    let strand = wave3(vec3f(q.x / (30.0 * fibre), q.y / fibre, 0.0) + own, r.seed + 3u);
    g.y = strand.y * r.own[4] * ff;
    if (r.layers > 0u) {
      // source: open vessels in early wood, stretched along the same fibres
      let opening = max(0.0, -strand.w) * (1.0 - late) * (1.0 - knot) * ff;
      heightM -= (1.0 - gap) * fibre * opening * opening;
      g += vec2f(strand.x / 30.0, strand.y) * (2.0 * opening * (1.0 - late) * (1.0 - knot) * ff);
      if (!heightOnly) { grainShade += 0.08 * strand.w * ff; }
    }
    heightM += (1.0 - gap) * strand.w * fibre * r.own[4] * ff;
  }
  heightM += (1.0 - gap) * (y - 0.5 * h) * 2.0 * r.own[2] * (mr(id, 4) - 0.5) * fh - gap * r.piece.z;
  g += select(vec2f(0, ridge), gradient * (ridge * sign(-slant.x)), r.layers > 0u);
  g.y += 2.0 * r.own[2] * (mr(id, 4) - 0.5) * fh;
  let s = select(g, g.yx, stands);
  let b = bumps(p, r.relief, 0.3, fp, r.seed + 9u);
  m.n = bend(n, b.xyz + (at.u * s.x + at.v * s.y) * (1.0 - gap));
  m.rough = lose(r.rough, b.w + (1.0 - ff * ff) * 0.59 * r.own[4] * r.own[4] + (1.0 - fh * fh) * 0.333 * r.own[2] * r.own[2] + 0.125 * years * years * (1.0 - f * f));
  if (r.layers > 0u && !heightOnly && r.rough < 0.65 && gap < 0.5) {
    // source: silky specular sheen along wood tracheid fibres
    surfaceOptics.glint = max(surfaceOptics.glint, 0.22 * (1.0 - gap) * (1.0 - years * 0.6));
    surfaceOptics.glintRough = 0.22;
    surfaceOptics.glintN = m.n;
  }
  m.shade = (1.0 + (r.own[1] * (2.0 * mr(id, 3) - 1.0) * fh + grainShade) * (1.0 - gap));
  // Weather takes the soft early wood first: late wood stands proud.
  let sunk = 0.45 * years * (1.0 - late);
  m.open = (1.0 - 0.85 * gap) * (1.0 - sunk);
  m.shade *= 1.0 - 0.5 * sunk;
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n), at = flatOf(p, n), stands = r.form === 1, q = stands ? [at.q[1], at.q[0]] as const : at.q, l = Math.max(r.piece.length, 1e-2), h = Math.max(r.piece.height, 1e-3), joint = Math.min(Math.max(r.piece.joint, 0), 0.3 * h), fh = seen(h, fp), ring = Math.max(own(r, 0), 2e-4);
    const j = Math.floor(q[1] / h), x = q[0] / l + materialRandom(materialHash(j, 5, 0, r.seed), 0), i = Math.floor(x), id = materialHash(i, j, 2, r.seed), y = q[1] - j * h, ends = Math.min(x - i, 1 - x + i) * l;
    const gap = mix(Math.min(1, joint / h), Math.max(lineOf(Math.min(y, h - y), joint, fp), lineOf(ends, joint, fp)), fh), self = (id & 1023) * 0.37;
    const years = r.answers.time * Math.sqrt(Math.min(Math.max(c.age, 0), 1));
    let ridge = 0, late = 0.225, bulge = 0;
    const many = Math.min(Math.max(own(r, 5), 0), 1), size = own(r, 6), fk = seen(size, fp);
    let knot = 0.0172 * many;
    if (fk > 0 && many > 0) { const k = cells2(q[0] * 0.35 / (8 * size) + self, q[1] / (8 * size) + self, r.seed + 4), far = Math.hypot(k.to[0] / 0.35, k.to[1] * 1.2) * 8 / (0.6 + 0.7 * materialRandom(k.id, 1)), there = +(materialRandom(k.id, 0) < many); knot = mix(knot, there * (1 - ease(0.85, 1.1, far)), fk); bulge = there * Math.exp(-0.35 * far * far) * size; }
    const hx = (materialRandom(id, 1) - 0.5) * 2.4 * h - y + 0.5 * h, hy = (0.15 + 1.3 * materialRandom(id, 2)) * h, f = seen(ring * Math.min(Math.hypot(hx, hy) / Math.max(Math.abs(hx), 1e-5), 12), fp);
    if (f > 0) {
      const sway = wave3([q[0] * 1.4 + self, q[1] * 6, 0], r.seed + 1)[3], d = Math.hypot(hx, hy) + sway * 0.012 + bulge, phase = d / ring - Math.floor(d / ring);
      late = mix(late, ease(0.55, 0.95, phase) * (1 - ease(0.95, 1, phase)), f); ridge = 0.5 * years * f * Math.sin(6.2831853 * phase) * Math.sign(-hx);
    }
    const fibre = Math.max(own(r, 3), 1e-4), ff = seen(fibre, fp), across = (ff > 0 ? wave3([q[0] / (30 * fibre) + self, q[1] / fibre, 0], r.seed + 3)[1] * own(r, 4) * ff : 0) + ridge + 2 * own(r, 2) * (materialRandom(id, 4) - 0.5) * fh, b = bumps(p, r.reliefM, 0.3, fp, r.seed + 9), sunk = 0.45 * years * (1 - late);
    return { ...m, share: mix4(mix4(mix4(slot(r, 0), slot(r, 1), late), slot(r, 2), knot), slot(r, 3), gap), n: bend(n, add([b[0], b[1], b[2]], stands ? at.u : at.v, across * (1 - gap))), rough: lose(r.rough, b[3] + (1 - ff * ff) * 0.59 * own(r, 4) ** 2 + (1 - fh * fh) * 0.333 * own(r, 2) ** 2 + 0.125 * years * years * (1 - f * f)), shade: (1 + own(r, 1) * (2 * materialRandom(id, 3) - 1) * fh * (1 - gap)) * (1 - 0.5 * sunk), open: (1 - 0.85 * gap) * (1 - sunk) };
  },
};
