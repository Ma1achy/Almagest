import finish from './finish.wgsl?raw';
import { crackShare } from './cracks';
import { add, bend, bumps, cells2, flatOf, lineOf, lose, matterOf, materialHash, mix, mix4, mixRough, materialRandom, mul, own, patches, patchesOf, seen, slot, sum4, wave3 } from '../laws';
import type { Family, Vector3 } from '../../../../core/physics/matter/types';

const sat = (x: number) => Math.min(Math.max(x, 0), 1);

export const finishForms = { split: 2, woven: 3, strands: 4 } as const;

export const coat: Family = {
  id: 'coat',
  numbers: ['share lost at the end', 'flake m', 'longest stroke m', 'distance of cracks m', 'width of cracks m', 'spread of shade of plates', 'tilt of plates', 'distance of rivets m', 'rivet m'],
  wgsl: /* wgsl */`
${Object.entries(finishForms).map(([name, form]) => 'const ' + name.toUpperCase() + ' = ' + form + 'u;').join('\n')}
${finish}
fn mat_coat(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  if (r.form == SPLIT || r.form == WOVEN || r.form == STRANDS) { return mat_finish(r, p, n, fp); }
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let age = clamp(c.age, 0.0, 1.0);
  var worn = clamp(c.edge, 0.0, 1.0);
  var gap = 0.0;
  var grey = 1.0;
  var g = vec3f(0.0);
  var lost = 0.0;
  if (r.form == 1u) {
    let l = max(r.piece.x, 1e-2);
    let h = max(r.piece.y, 1e-2);
    let joint = clamp(r.piece.w, 0.0, 0.2 * min(l, h));
    let f = shows(min(l, h), fp);
    gap = 1.0 - (1.0 - joint / l) * (1.0 - joint / h);
    if (f > 0.0) {
      let j = floor(at.q.y / h);
      let x = at.q.x / l + mr(mh(i32(j), 5, 0, r.seed), 0);
      let i = floor(x);
      let id = mh(i32(i), i32(j), 2, r.seed);
      let y = at.q.y - j * h;
      let dx = min(x - i, 1.0 - x + i) * l;
      let dy = min(y, h - y);
      gap = mix(gap, max(line_of(dx, joint, fp), line_of(dy, joint, fp)), f);
      worn = max(worn, 0.6 * exp(-min(dx, dy) / 0.02) * f);
      grey += r.own[5] * (2.0 * mr(id, 0) - 1.0) * f;
      g += (at.u * (mr(id, 1) - 0.5) + at.v * (mr(id, 2) - 0.5)) * (2.0 * r.own[6] * f);
      let fr = shows(r.own[8], fp);
      if (fr > 0.0 && r.own[7] > 0.0) {
        // One row of rivets along every seam.
        let along = select(at.q.x, y, dx < dy) / r.own[7];
        let u = (along - floor(along) - 0.5) * r.own[7];
        let v = min(dx, dy) - 1.6 * r.own[8];
        let d = length(vec2f(u, v)) / (0.5 * r.own[8]);
        heightM += 0.225 * r.own[8] * max(0.0, 1.0 - d * d) * fr;
        if (d < 1.0) { let e = select(vec2f(u, v * sign(0.5 * h - y)), vec2f(v * sign(0.5 - x + i), u), dx < dy) / (0.5 * r.own[8]); g -= (at.u * e.x + at.v * e.y) * (0.9 * fr); }
      }
    }
    lost += (1.0 - f * f) * 0.667 * r.own[6] * r.own[6];
  }
  let gone = clamp(r.own[0] * age * (0.5 + c.own) + r.ages.x * worn * age, 0.0, 1.0);
  let flake = max(r.own[1], 1e-3);
  // Where a coat ends it has an edge, and shade under it.
  let rim = patches_of(p, flake, gone, 0.03, fp, r.seed);
  let off = rim.w;
  var bare = 0.0;
  if (!heightOnly) { bare = patches(p, flake, 0.88 * gone, fp, r.seed); }
  g -= rim.xyz * 1.4;
  let edge = length(rim.xyz);
  let turned = slot(r, 2u) + (slot(r, 3u) - slot(r, 2u)) * clamp(r.answers.y * age * 1.5, 0.0, 1.0);
  m.share = slot(r, 0u) * (1.0 - off) + slot(r, 1u) * (off - min(bare, off)) + turned * min(bare, off);
  let far = r.own[3];
  var crack = 0.0;
  if (far > 0.0 && age > 0.0) {
    let wide = r.own[4] * sqrt(age);
    crack = crackShare(r, p, fp, far, wide);
  }
  let b = bumps(p, r.relief, max(r.own[2], 1e-3), fp, r.seed + 9u);
  if (r.layers > 0u && !heightOnly) {
    // source: trowel sweep arcs on plaster/wash and aggregate/primer rim shading on coated panels
    if (r.form == 0u && r.own[2] >= 0.3) {
      let sweepM = 0.28 * r.own[2];
      let sw = shows(sweepM, fp);
      if (sw > 0.0) {
        let arc = wave3(vec3f(at.q.x / (2.4 * sweepM), at.q.y / sweepM, 0.0), r.seed + 25u);
        g += (at.u * arc.x * 0.4 + at.v * arc.y) * (0.045 * sw * (1.0 - off));
        grey += 0.05 * arc.w * sw * (1.0 - off);
      }
    } else if (r.form == 1u) {
      let fineM = 0.16;
      let fm = shows(fineM, fp);
      if (fm > 0.0) {
        let mot = wave3(vec3f(at.q.x / fineM, at.q.y / (2.5 * fineM), 0.0), r.seed + 26u);
        grey += 0.065 * mot.w * fm * (1.0 - gap);
        g += (at.u * mot.x + at.v * mot.y * 0.4) * (0.03 * fm * (1.0 - gap));
      }
    }
  }
  heightM -= gap * r.piece.z + off * r.relief + crack * r.own[4];
  m.n = bend(n, b.xyz + g * (1.0 - gap));
  m.rough = lose(mix_rough(r.rough, 0.75, off), b.w + lost);
  m.shade = grey * select(1.0, 1.0 - 0.18 * clamp(edge, 0.0, 1.0), r.layers > 0u);
  m.open = (1.0 - 0.7 * gap) * (1.0 - 0.8 * crack) * (1.0 - 0.35 * edge);
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n), at = flatOf(p, n), age = sat(c.age);
    let worn = sat(c.edge), gap = 0, shade = 1, g: Vector3 = [0, 0, 0], lost = 0, crack = 0;
    if (r.form === 1) {
      const l = Math.max(r.piece.length, 1e-2), h = Math.max(r.piece.height, 1e-2), joint = Math.min(Math.max(r.piece.joint, 0), 0.2 * Math.min(l, h)), f = seen(Math.min(l, h), fp);
      gap = 1 - (1 - joint / l) * (1 - joint / h);
      if (f > 0) {
        const j = Math.floor(at.q[1] / h),
          x = at.q[0] / l + materialRandom(materialHash(j, 5, 0, r.seed), 0),
          i = Math.floor(x),
          id = materialHash(i, j, 2, r.seed),
          y = at.q[1] - j * h,
          dx = Math.min(x - i, 1 - x + i) * l,
          dy = Math.min(y, h - y),
          size = own(r, 8),
          fr = seen(size, fp);
        gap = mix(gap, Math.max(lineOf(dx, joint, fp), lineOf(dy, joint, fp)), f);
        worn = Math.max(worn, 0.6 * Math.exp(-Math.min(dx, dy) / 0.02) * f);
        shade += own(r, 5) * (2 * materialRandom(id, 0) - 1) * f;
        g = add(mul(at.u, (materialRandom(id, 1) - 0.5) * 2 * own(r, 6) * f), at.v, (materialRandom(id, 2) - 0.5) * 2 * own(r, 6) * f);
        if (fr > 0 && own(r, 7) > 0) {
          const side = dx < dy, t = (side ? y : at.q[0]) / own(r, 7), u = (t - Math.floor(t) - 0.5) * own(r, 7), v = Math.min(dx, dy) - 1.6 * size, d = Math.hypot(u, v) / (0.5 * size);
          if (d < 1) {
            const e = side ? [v * Math.sign(0.5 - x + i), u] : [u, v * Math.sign(0.5 * h - y)];
            g = add(add(g, at.u, -e[0]! / (0.5 * size) * 0.9 * fr), at.v, -e[1]! / (0.5 * size) * 0.9 * fr);
          }
        }
      }
      lost += (1 - f * f) * 0.667 * own(r, 6) ** 2;
    }
    const gone = sat(own(r, 0) * age * (0.5 + c.own) + r.answers.touch * worn * age),
      flake = Math.max(own(r, 1), 1e-3),
      rim = patchesOf(p, flake, gone, 0.03, fp, r.seed),
      off = rim[3],
      bare = Math.min(patches(p, flake, 0.88 * gone, fp, r.seed), off),
      far = own(r, 3);
    if (far > 0 && age > 0) {
      crack = crackShare(r, p, fp, far, own(r, 4) * Math.sqrt(age));
    }
    const b = bumps(p, r.reliefM, Math.max(own(r, 2), 1e-3), fp, r.seed + 9);
    return {
      ...m,
      share: sum4(sum4(mul4(slot(r, 0), 1 - off), slot(r, 1), off - bare), mix4(slot(r, 2), slot(r, 3), sat(r.answers.water * age * 1.5)), bare),
      n: bend(n, add([b[0], b[1], b[2]], add(g, [rim[0], rim[1], rim[2]], -1.4), 1 - gap)),
      rough: lose(mixRough(r.rough, 0.75, off), b[3] + lost),
      shade,
      open: (1 - 0.7 * gap) * (1 - 0.8 * crack) * (1 - 0.35 * Math.hypot(rim[0], rim[1], rim[2])) };
  },
};
const mul4 = (a: [number, number, number, number], k: number) => a.map(x => x * k) as typeof a;

export const metal: Family = {
  id: 'metal',
  numbers: ['scratch m', 'width of a scratch m', 'slope of a scratch', 'longest dent m', 'share of scale', 'patch of scale m', 'slope of brushing', 'width of brushing m'],
  wgsl: /* wgsl */`
fn mat_metal(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  var scale = 0.0;
  var scaleRim = vec3f(0.0);
  if (!heightOnly) {
    if (r.layers > 0u && r.own[4] > 0.0) {
      let sp = patches_of(p, max(r.own[5], 1e-3), r.own[4], 0.04, fp, r.seed);
      scale = sp.w;
      scaleRim = sp.xyz;
    } else {
      scale = patches(p, max(r.own[5], 1e-3), r.own[4], fp, r.seed);
    }
  }
  let used = clamp(0.15 + c.age * r.ages.x, 0.0, 1.0);
  let marks = scratchCuts(at, fp, r.seed, max(r.own[0], 1e-3), r.own[1], r.own[2], used);
  let freshCut = select(0.0, scratchBright, r.layers > 0u && !heightOnly);
  // source: fresh mechanical abrasion cuts through dark mill-scale to expose bright polished bare metal
  scale *= 1.0 - 0.85 * freshCut;
  m.share = mix(slot(r, 0u), slot(r, 1u), scale);
  var g = marks.xyz - scaleRim * 0.45;
  var lost = marks.w;
  let hair = max(r.own[7], 1e-5);
  let fh = shows(hair, fp);
  if (fh > 0.0 && r.own[6] > 0.0) {
    let brush = wave3(vec3f(at.q.x / (150.0 * hair), at.q.y / hair, 0.0), r.seed + 15u);
    heightM += brush.w * hair * r.own[6] * fh;
    g += at.v * (brush.y * r.own[6] * fh);
  }
  brushVariance = (1.0 - fh * fh) * 0.59 * r.own[6] * r.own[6];
  lost += brushVariance;
  if ((r.flags & BRUSHED) != 0u && brushVariance > 0.0) {
    // source: variance of the average of N independent grooves falls as 1/N. Each octave resolves the difference.
    for (var j = 1u; j <= 5u; j++) {
      let count = f32(1u << j);
      let widthM = count * hair;
      let weight = shows(widthM, fp);
      if (weight > 0.0) {
        let cut = wave3(vec3f(at.q.x / r.own[0], at.q.y / widthM, 0.0), r.seed + 15u + j);
        let variance = brushVariance * weight * weight / count;
        let riseM = widthM * sqrt(variance);
        heightM += riseM * cut.w;
        let slope = riseM * (at.u * (cut.x / r.own[0]) + at.v * (cut.y / widthM));
        bundleSlope += vec4f(slope, variance);
      }
    }
  }
  let b = bumps(p, r.relief, max(r.own[3], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, g + b.xyz);
  let baseRough = mix_rough(mix_rough(r.rough, 0.6, scale), 0.08, 0.75 * freshCut);
  m.rough = lose(baseRough, lost + b.w);
  if (freshCut > 0.0) {
    surfaceOptics.glint = max(surfaceOptics.glint, 0.85 * freshCut);
    surfaceOptics.glintRough = 0.05;
    surfaceOptics.glintN = m.n;
  }
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n),
      at = flatOf(p, n),
      scale = patches(p, Math.max(own(r, 5), 1e-3), own(r, 4), fp, r.seed),
      used = sat(0.15 + c.age * r.answers.touch),
      steep = own(r, 2),
      hair = Math.max(own(r, 7), 1e-5),
      fh = seen(hair, fp);
    let g: Vector3 = [0, 0, 0], lost = 0, s = Math.max(own(r, 0), 1e-3);
    for (let i = 0; i < 2; i++, s *= 0.37) {
      const wide = Math.min(own(r, 1), 0.1 * s), f = seen(s, fp);
      if (f > 0 && steep > 0) {
        const k = cells2(at.q[0] / s + i * 3.3, at.q[1] / s + i * 3.3, r.seed + 11 + i),
          a = 6.2831853 * materialRandom(k.id, 0),
          t = [Math.cos(a), Math.sin(a)] as const,
          d = k.to[1] * t[0] - k.to[0] * t[1],
          along = Math.abs(k.to[0] * t[0] + k.to[1] * t[1]),
          q = sat((along - 0.3) / 0.15);
        const e = steep * (2 * materialRandom(k.id, 2) - 1) * +(materialRandom(k.id, 1) < used) * lineOf(Math.abs(d) * s, wide, fp) * (1 - q * q * (3 - 2 * q)) * f;
        g = add(add(g, at.u, -t[1] * e), at.v, t[0] * e);
      }
      lost += (1 - seen(wide, fp) * f) * 0.75 * wide / s * used * 0.333 * steep * steep;
    }
    if (fh > 0 && own(r, 6) > 0) g = add(g, at.v, wave3([at.q[0] / (150 * hair), at.q[1] / hair, 0], r.seed + 15)[1] * own(r, 6) * fh);
    lost += (1 - fh * fh) * 0.59 * own(r, 6) ** 2;
    const b = bumps(p, r.reliefM, Math.max(own(r, 3), 1e-3), fp, r.seed + 9);
    return { ...m, share: mix4(slot(r, 0), slot(r, 1), scale), n: bend(n, add(g, [b[0], b[1], b[2]])), rough: lose(mixRough(r.rough, 0.6, scale), lost + b[3]) };
  },
};

export const leaf: Family = {
  id: 'leaf',
  numbers: ['distance of side veins m', 'width of the rib m', 'rise of the tissue between veins', 'smallest field m', 'thickness m', 'share dead at the end'],
  wgsl: /* wgsl */`
fn mat_leaf(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let at = flat_of(p, n);
  let l = max(r.piece.x, 1e-3);
  let far = max(r.own[0], 1e-4);
  let rib = max(r.own[1], 0.0);
  let y = abs(at.q.y);
  let f = shows(far, fp);
  // Side veins leave the rib at a slant and bend forward.
  var wander = 0.0;
  if (r.layers > 0u && !heightOnly && f > 0.0) {
    wander = 0.16 * wave3(vec3f(at.q / (2.5 * far), 0.0), r.seed + 7u).w * f;
  }
  let t = (at.q.x - 0.75 * y - 1.5 * y * y / l) / far + wander;
  let d = abs(t - floor(t) - 0.5) * far * 0.8;
  let side = 0.4 * rib;
  var vein = min(1.0, 1.25 * side / far);
  var g = vec3f(0.0);
  if (f > 0.0) {
    vein = mix(vein, line_of(d, side, fp), f);
    let between = d / (0.4 * far);
    heightM += d * (1.0 - 0.5 * between) * r.own[2] * f;
    g = (at.u * 0.8 - at.v * (0.6 * sign(at.q.y))) * (r.own[2] * (1.0 - between) * sign(t - floor(t) - 0.5) * f);
  }
  vein = max(vein, line_of(y, rib * clamp(1.0 - at.q.x / l, 0.15, 1.0), fp));
  let field = max(r.own[3], 1e-5);
  let ff = shows(field, fp);
  var net = 0.23;
  if (ff > 0.0) {
    let k = cells2(at.q / field, r.seed);
    net = mix(net, 1.0 - smoothstep(0.0, 0.12, k.edge), ff);
    g += (at.u * k.to.x + at.v * k.to.y) * (r.own[2] * ff);
    if (r.layers > 0u) {
      heightM -= 0.5 * field * dot(k.to.xy, k.to.xy) * r.own[2] * ff;
    }
  }
  if (r.layers > 0u && rib > 0.0) {
    // source: triangular section of the tapering midrib. Secondary veins turn with the derivative of their centre line.
    let halfM = 0.5 * rib * clamp(1.0 - at.q.x / l, 0.15, 1.0);
    let rise = shows(2.0 * halfM, pixelSpanM(at.v, fp));
    heightM += max(0.0, halfM - y) * rise;
    if (y < halfM) { g -= at.v * sign(at.q.y) * rise; }
    g -= at.v * (2.4 * at.q.y / l * r.own[2] * (1.0 - d / (0.4 * far)) * sign(fract(t) - 0.5) * f);
  }
  var dead = 0.0;
  if (!heightOnly) { dead = patches(p, 3.0 * far, clamp(r.own[5] * c.age * (0.5 + c.own), 0.0, 1.0), fp, r.seed + 1u) * (1.0 - vein); }
  m.share = mix(mix(slot(r, 0u), slot(r, 1u), clamp(vein + 0.35 * net * (1.0 - vein), 0.0, 1.0)), slot(r, 2u), dead);
  let b = bumps(p, r.relief, 2.0 * far, fp, r.seed + 9u);
  m.n = bend(n, g + b.xyz);
  m.rough = lose(mix_rough(r.rough, 0.7, dead), b.w + (2.0 - f * f - ff * ff) * 0.2 * r.own[2] * r.own[2]);
  if (r.layers > 0u && !heightOnly && dead < 0.9) {
    // source: waxy epicuticular leaf cuticle sheen over live chlorophyll lamina
    surfaceOptics.glint = max(surfaceOptics.glint, 0.30 * (1.0 - dead) * (1.0 - 0.4 * vein));
    surfaceOptics.glintRough = 0.15;
    surfaceOptics.glintN = m.n;
  }
  m.thick_m = r.own[4];
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n),
      at = flatOf(p, n),
      l = Math.max(r.piece.length, 1e-3),
      far = Math.max(own(r, 0), 1e-4),
      rib = Math.max(own(r, 1), 0),
      [x, w] = at.q,
      y = Math.abs(w),
      f = seen(far, fp),
      t = (x - 0.75 * y - 1.5 * y * y / l) / far,
      off = t - Math.floor(t) - 0.5,
      d = Math.abs(off) * far * 0.8,
      side = 0.4 * rib,
      high = own(r, 2);
    let vein = Math.min(1, 1.25 * side / far), g: Vector3 = [0, 0, 0], net = 0.23;
    if (f > 0) { vein = mix(vein, lineOf(d, side, fp), f);
    const by = high * (1 - d / (0.4 * far)) * Math.sign(off) * f;
    g = add(mul(at.u, 0.8 * by), at.v, -0.6 * Math.sign(w) * by); }
    vein = Math.max(vein, lineOf(y, rib * Math.min(Math.max(1 - x / l, 0.15), 1), fp));
    const field = Math.max(own(r, 3), 1e-5), ff = seen(field, fp);
    if (ff > 0) {
      const k = cells2(x / field, w / field, r.seed), q = sat(k.edge / 0.12);
      net = mix(net, 1 - q * q * (3 - 2 * q), ff);
      g = add(add(g, at.u, k.to[0] * high * ff), at.v, k.to[1] * high * ff);
    }
    const dead = patches(p, 3 * far, sat(own(r, 5) * c.age * (0.5 + c.own)), fp, r.seed + 1) * (1 - vein), b = bumps(p, r.reliefM, 2 * far, fp, r.seed + 9);
    return {
      ...m,
      share: mix4(mix4(slot(r, 0), slot(r, 1), sat(vein + 0.35 * net * (1 - vein))), slot(r, 2), dead),
      n: bend(n, add(g, [b[0], b[1], b[2]])),
      rough: lose(mixRough(r.rough, 0.7, dead), b[3] + (2 - f * f - ff * ff) * 0.2 * high * high),
      thickM: own(r, 4) };
  },
};
