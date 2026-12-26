/** Rock: crystals grown into one another, and beds laid on one another. Both asked in space, so a wall is never a drawn-out plan. */
import { add, bend, bumps, cells3, dot, ease, lineOf, lose, matterOf, mix, mix4, mixRough, mh, mr, mul, oneOf, own, patchesOf, seen, slot, wave3 } from '../laws';
import type { Family, V3 } from '../../../core/matter-types';

const mhBed = (k: number, what: number, seed: number) => mh(k, what, 0, seed);

/** Granite, basalt, marble, snow and salt: every crystal is one substance. Large ones, set in the rest, are substance 1. */
export const crystal: Family = {
  id: 'crystal',
  numbers: ['share of large crystals', 'size of large crystals m', 'tilt of faces', 'spread of shade', 'longest bump m'],
  wgsl: /* wgsl */`
fn mat_crystal(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let s = max(r.piece.x, 1e-4);
  let f = shows(s, fp);
  let big = max(r.own[1], s);
  let fb = shows(big, fp);
  let large = clamp(r.own[0], 0.0, 1.0);
  var share = one_of(r.share, 4u, 0.0, 0.0);
  var tilt = vec3f(0.0);
  var grey = 1.0;
  if (f > 0.0) {
    // Crystals grow until they meet: their borders wander.
    let k = cells3(p / s + 0.13 * wave3(p * (1.7 / s), r.seed + 2u).xyz, r.seed);
      let id = k.id;
    share = one_of(r.share, 4u, mr(id, 0), f);
    tilt = (vec3f(mr(id, 1), mr(id, 2), mr(id, 3)) - 0.5) * f;
    grey += r.own[3] * (2.0 * mr(id, 4) - 1.0) * f;
  }
  var held = large;
  if (fb > 0.0 && large > 0.0) {
    let k = cells3(p / big, r.seed + 1u);
      let id = k.id;
    let here = select(0.0, 1.0, mr(id, 0) < large);
    held = mix(large, here, fb);
    tilt = mix(tilt, (vec3f(mr(id, 1), mr(id, 2), mr(id, 3)) - 0.5) * fb, here * fb);
  }
  m.share = mix(share, slot(r, 1u), held);
  let b = bumps(p, r.relief, max(r.own[4], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, b.xyz + tilt * (2.0 * r.own[2]));
  m.rough = lose(r.rough, b.w + (1.0 - f * f) * 0.667 * r.own[2] * r.own[2]);
  m.shade = grey;
  return m;
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), s = Math.max(r.piece.length, 1e-4), f = seen(s, fp), big = Math.max(own(r, 1), s), fb = seen(big, fp), large = Math.min(Math.max(own(r, 0), 0), 1), three = (id: number, k: number): V3 => [(mr(id, 1) - 0.5) * k, (mr(id, 2) - 0.5) * k, (mr(id, 3) - 0.5) * k];
    let share = oneOf(r.share, 4, 0, 0), tilt: V3 = [0, 0, 0], shade = 1, set = large;
    if (f > 0) { const w = wave3(mul(p, 1.7 / s), r.seed + 2), k = cells3(add(mul(p, 1 / s), [w[0], w[1], w[2]], 0.13), r.seed); share = oneOf(r.share, 4, mr(k.id, 0), f); tilt = three(k.id, f); shade += own(r, 3) * (2 * mr(k.id, 4) - 1) * f; }
    if (fb > 0 && large > 0) { const k = cells3(mul(p, 1 / big), r.seed + 1), here = +(mr(k.id, 0) < large), t = three(k.id, fb); set = mix(large, here, fb); tilt = tilt.map((x, i) => mix(x, t[i]!, here * fb)) as unknown as V3; }
    const b = bumps(p, r.reliefM, Math.max(own(r, 4), 1e-3), fp, r.seed + 9);
    return { ...m, share: mix4(share, slot(r, 1), set), n: bend(n, add([b[0], b[1], b[2]], tilt, 2 * own(r, 2))), rough: lose(r.rough, b[3] + (1 - f * f) * 0.667 * own(r, 2) ** 2), shade };
  },
};

/** Limestone, sandstone, shale, slate: beds of their own thickness and mix, fine layers in them, pits. */
export const layered: Family = {
  id: 'layered',
  numbers: ['dip, rise over run', 'way of the dip', 'fine layer m', 'spread of shade', 'waves of the beds m', 'pit m', 'share of pits', 'longest bump m', 'how far beds differ'],
  wgsl: /* wgsl */`
fn mat_layered(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let thick = max(r.piece.y, 1e-3);
  let up = vec3f(r.own[0] * cos(r.own[1]), r.own[0] * sin(r.own[1]), 1.0);
  var z = dot(p, up);
  if (r.own[4] > 0.0) { z += r.own[4] * wave3(p / (6.0 * thick), r.seed + 3u).w; }
  // How much height a pixel takes in: little on a level top.
  let tall = fp * max(length(up - n * dot(up, n)), 0.02);
  let f = shows(thick, tall);
  let mean = one_of(r.share, 4u, 0.0, 0.0);
  m.share = mean;
  var grey = 1.0;
  var free = 0.961;
  var g = vec3f(0.0);
  if (f > 0.0) {
    let t = z / thick;
    let i = floor(t + 0.5);
    let k = i32(i);
    let border = i + 0.7 * (mr(mh(k, 1, 0, r.seed), 0) - 0.5);
    let bed = mh(select(k, k - 1, t < border), 2, 0, r.seed);
    let d = (t - border) * thick;
    m.share = mix(mean, one_of(r.share, 4u, mr(bed, 0), 1.0), clamp(r.own[8], 0.0, 1.0) * f);
    grey += r.own[3] * (2.0 * mr(bed, 1) - 1.0) * f;
    let part = 0.03 * thick + 0.5 * tall;
    free = mix(free, 1.0 - 0.65 * (0.03 * thick / part) * exp(-abs(d) / part), f);
    g = up * (clamp(d / part, -1.0, 1.0) * exp(-abs(d) / part) * f * 0.9);
  }
  let fine = max(r.own[2], 0.0);
  let ff = select(0.0, shows(fine, tall), fine > 0.0);
  if (ff > 0.0) { grey += 0.8 * r.own[3] * ff * wave3(vec3f(p.xy * (0.04 / fine), z / fine), r.seed + 5u).w; }
  let hole = patches_of(p, max(r.own[5], 1e-3), r.own[6], 0.12, fp, r.seed + 6u);
  let pit = hole.w;
  g -= hole.xyz * 1.5;
  let b = bumps(p, r.relief, max(r.own[7], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, b.xyz + g);
  m.rough = lose(r.rough, b.w + 0.05 * (1.0 - f * f));
  m.shade = grey * (1.0 - 0.15 * pit);
  m.open = free * (1.0 - 0.5 * pit);
  return m;
}
`,
  twin(r, p, n, fp) {
    const m = matterOf(r, n), thick = Math.max(r.piece.height, 1e-3), up: V3 = [own(r, 0) * Math.cos(own(r, 1)), own(r, 0) * Math.sin(own(r, 1)), 1];
    const z = dot(p, up) + (own(r, 4) > 0 ? own(r, 4) * wave3(mul(p, 1 / (6 * thick)), r.seed + 3)[3] : 0), tall = fp * Math.max(Math.hypot(...add(up, n, -dot(up, n))), 0.02), f = seen(thick, tall), mean = oneOf(r.share, 4, 0, 0);
    let share = mean, grey = 1, free = 0.961, g: V3 = [0, 0, 0];
    if (f > 0) {
      const t = z / thick, k = Math.floor(t + 0.5), border = k + 0.7 * (mr(mhBed(k, 1, r.seed), 0) - 0.5), bed = mhBed(t < border ? k - 1 : k, 2, r.seed), d = (t - border) * thick, part = 0.03 * thick + 0.5 * tall, dies = Math.exp(-Math.abs(d) / part);
      share = mix4(mean, oneOf(r.share, 4, mr(bed, 0), 1), Math.min(Math.max(own(r, 8), 0), 1) * f); grey += own(r, 3) * (2 * mr(bed, 1) - 1) * f;
      free = mix(free, 1 - 0.65 * (0.03 * thick / part) * dies, f); g = mul(up, Math.min(Math.max(d / part, -1), 1) * dies * f * 0.9);
    }
    const fine = Math.max(own(r, 2), 0), ff = fine > 0 ? seen(fine, tall) : 0;
    if (ff > 0) grey += 0.8 * own(r, 3) * ff * wave3([p[0] * (0.04 / fine), p[1] * (0.04 / fine), z / fine], r.seed + 5)[3];
    const hole = patchesOf(p, Math.max(own(r, 5), 1e-3), own(r, 6), 0.12, fp, r.seed + 6), pit = hole[3], b = bumps(p, r.reliefM, Math.max(own(r, 7), 1e-3), fp, r.seed + 9);
    return { ...m, share, n: bend(n, add(add([b[0], b[1], b[2]], g), [hole[0], hole[1], hole[2]], -1.5)), rough: lose(r.rough, b[3] + 0.05 * (1 - f * f)), shade: grey * (1 - 0.15 * pit), open: free * (1 - 0.5 * pit) };
  },
};
/** Ice: clear, clouded with bubbles, cracked, and drifted over with snow. Light through it waits for thick_m to be drawn. */
export const ice: Family = {
  id: 'ice',
  numbers: ['share of bubbly ice', 'size of clouds m', 'distance of cracks m', 'width of cracks m', 'share of snow', 'size of drifts m', 'longest swell m', 'depth light goes m'],
  wgsl: /* wgsl */`
fn mat_ice(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  let cloud = patches_of(p, max(r.own[1], 1e-3), r.own[0], 0.3, fp, r.seed).w;
  let drift = patches_of(p, max(r.own[5], 1e-3), r.own[4] * smoothstep(-0.2, 0.7, c.up), 0.08, fp, r.seed + 4u);
  let snow = drift.w;
  let far = max(r.own[2], 1e-3);
  let wide = min(max(r.own[3], 0.0), 0.2 * far);
  let f = shows(far, fp);
  var crack = min(1.0, 2.8 * wide / far);
  if (f > 0.0 && wide > 0.0) {
    let k = cells3(p / far + 0.05 * wave3(p * (2.0 / far), r.seed + 8u).xyz, r.seed + 7u);
    crack = mix(crack, line_of(k.edge * far, wide * 2.0 * mr(k.id, 1), fp), f);
  }
  let clear = mix(slot(r, 0u), slot(r, 1u), cloud);
  let white = 1.0 - (1.0 - snow) * (1.0 - 0.8 * crack);
  m.share = mix(clear, slot(r, 2u), white);
  let b = bumps(p, r.relief, max(r.own[6], 1e-3), fp, r.seed + 9u);
  m.n = bend(n, b.xyz * (1.0 - 0.6 * snow) + drift.xyz * 0.8);
  m.rough = lose(mix_rough(r.rough, 0.8, white), b.w);
  m.thick_m = r.own[7] * (1.0 - white);
  return m;
}
`,
  twin(r, p, n, fp, c) {
    const m = matterOf(r, n), size = (i: number) => Math.max(own(r, i), 1e-3), cloud = patchesOf(p, size(1), own(r, 0), 0.3, fp, r.seed)[3], drift = patchesOf(p, size(5), own(r, 4) * ease(-0.2, 0.7, c.up), 0.08, fp, r.seed + 4), snow = drift[3], far = size(2), wide = Math.min(Math.max(own(r, 3), 0), 0.2 * far), f = seen(far, fp);
    let crack = Math.min(1, 2.8 * wide / far);
    if (f > 0 && wide > 0) { const w = wave3(mul(p, 2 / far), r.seed + 8), k = cells3(p.map((x, i) => x / far + 0.05 * w[i]!) as unknown as V3, r.seed + 7); crack = mix(crack, lineOf(k.edge * far, wide * 2 * mr(k.id, 1), fp), f); }
    const white = 1 - (1 - snow) * (1 - 0.8 * crack), b = bumps(p, r.reliefM, size(6), fp, r.seed + 9);
    return { ...m, share: mix4(mix4(slot(r, 0), slot(r, 1), cloud), slot(r, 2), white), n: bend(n, add(mul([b[0], b[1], b[2]], 1 - 0.6 * snow), [drift[0], drift[1], drift[2]], 0.8)), rough: lose(mixRough(r.rough, 0.8, white), b[3]), thickM: own(r, 7) * (1 - white) };
  },
};
