/**
 * Parts that work: ports, windows, pressed hulls, wings, coolers, dishes, tanks, arms, small craft. Each takes its size from what it does; none is there for show.
 * Forms and measures are those of space-builders/src/parts.rs on cloud/space-stations 1352827d9, for builders who bolt and who see. z runs out of a part.
 */
import { Chance, Solid, TAU, add, at, between, face, moved, on, round, spun, sub, joined, times, unit, way, type Frame3, type Profile } from './solid';
import type { V3 } from '../../core/matter-types';
import { K, type Stuff } from './stuff';

/** Half the thickness of a bar to hold, the reach between two holds, and the hatch, m: from the bodies of the crew, 1.7 m tall. */
export const HAND = { grip: 0.0175, gap: 0.714, hatch: 1.045 } as const;
const Z: V3 = [0, 0, 1];

/** A bar to hold: two feet and a grip. */
export function rail(m: Solid, t: Frame3, a: V3, b: V3, out: V3): void {
  const lift = times(unit(out), 0.07), p = on(t, add(a, lift)), q = on(t, add(b, lift)), u = unit(way(t, out)), d = unit(sub(q, p));
  m.beam(p, q, HAND.grip * 2, HAND.grip * 1.1, u, K.yellow);
  for (const [e0, s] of [[a, 1], [b, -1]] as const) { const e = add(on(t, e0), d, 0.03 * s); m.beam(e, add(e, u, 0.075), 0.035, 0.022, d, K.alu); m.slab(face(add(e, u, 0.006), u, d), [0.1, 0.06, 0.012], K.alu); }
}
/** A round port: petals' ring, seal and bolts, and a shut hatch with its wheel, latches and small window. */
export function port(m: Solid, t: Frame3, r: number): void {
  const P = (x: number, y: number, z: number) => on(t, [x, y, z]);
  m.turned(t, [[r * 1.12, -0.25], [r * 1.12, 0], [r * 1.06, 0.05], [r * 0.97, 0.05], [r * 0.95, -0.03], [r * 0.8, -0.06]], 40, 0, TAU, 0.4, K.alu);
  m.ring(moved(t, [0, 0, 0.055]), r * 1.01, 0.012, 40, 6, K.rubber);
  for (let i = 0; i < 16; i++) { const p = add(times(round(TAU * (i + 0.5) / 16), r * 1.09), Z, 0.02); m.rod(on(t, p), on(t, add(p, Z, 0.05)), 0.016, 6, K.steel); }
  m.turned(t, [[r * 0.8, -0.06], [r * 0.72, -0.02], [r * 0.3, 0.02], [0, 0.03]], 32, 0, TAU, 0.5, K.white);
  const pane = moved(t, [r * 0.33, 0, 0.02]);
  m.turned(pane, [[0.1, 0.014], [0, 0.014]], 32, 0, TAU, 0.5, K.glass); m.ring(pane, 0.115, 0.018, 48, 12, K.alu);
  for (let i = 0; i < 8; i++) { const a = TAU * i / 8, x = r * 0.33 + 0.145 * Math.cos(a), y = 0.145 * Math.sin(a); m.rod(P(x, y, 0.012), P(x, y, 0.03), 0.009, 8, K.steel); }
  for (let i = 0; i < 12; i++) {
    const d = round(TAU * (i + 0.5) / 12), o: Frame3 = { x: way(t, d), y: way(t, [-d[1], d[0], 0]), z: t.z, p: on(t, times(d, r * 0.755)) };
    m.block(o, [r * 0.1, 0.055, 0.045], 0.008, K.steel); m.rod(on(o, [-0.01, 0, 0.02]), on(o, [-0.01, 0, 0.045]), 0.012, 8, K.alu);
  }
  for (const a of [0.9, 2.2, 4.1, 5.4]) { const d = round(a); m.tube(on(t, add([-r * 0.2, 0, 0.03], d, 0.04)), on(t, add([0, 0, 0.02], d, r * 0.7)), 0.008, 6, K.alu); }
  m.rod(P(-0.1, r * 0.42, 0), P(-0.1, r * 0.42, 0.05), 0.03, 16, K.alu); m.turned(moved(t, [-0.1, r * 0.42, 0.05]), [[0.036, 0], [0.036, 0.015], [0, 0.02]], 12, 0, TAU, 0.3, K.yellow);
  for (const y of [-0.12, 0.12]) m.block(moved(t, [-r * 0.86, y, 0.03]), [0.12, 0.05, 0.06], 0.01, K.alu);
  m.rod(P(-r * 0.86, -0.17, 0.06), P(-r * 0.86, 0.17, 0.06), 0.016, 10, K.steel); m.ring(moved(t, [-r * 0.2, 0, 0.1]), r * 0.16, 0.014, 48, 10, K.steel);
  for (let k = 0; k < 3; k++) { const c: V3 = [-r * 0.2, 0, 0.1]; m.rod(on(t, c), on(t, add(c, round(TAU * k / 3), r * 0.16)), 0.008, 8, K.steel); }
  m.rod(P(-r * 0.2, 0, 0), P(-r * 0.2, 0, 0.1), 0.02, 8, K.steel);
  for (let k = 0; k < 4; k++) { const a = Math.PI / 2 * k + 0.4; rail(m, t, times(round(a), r * 0.5), times(round(a + 0.7), r * 0.5), Z); }
}
/** A window to look out of: ring, pane, and a lid that stands open by `lid`. */
export function window(m: Solid, t: Frame3, r: number, lid: number): void {
  m.turned(t, [[r * 1.35, -0.12], [r * 1.35, 0.03], [r * 1.22, 0.06], [r * 1.02, 0.06], [r, 0], [r, -0.3]], 32, 0, TAU, 0.35, K.alu); m.turned(moved(t, [0, 0, 0.01]), [[r, 0], [0, 0]], 32, 0, TAU, 0.5, K.glass);
  const q = joined({ ...spun(t.x, lid), p: on(t, [0, r * 1.38, 0.05]) }, { ...t, p: [0, 0, 0] });
  m.turned(moved(q, [0, -r * 1.3, 0.03]), [[0, 0], [r * 1.28, 0], [r * 1.28, 0.02], [r * 1.2, 0.05], [0, 0.05]], 32, 0, TAU, 0.4, K.blanket); m.rod(on(t, [-0.12, r * 1.38, 0.05]), on(t, [0.12, r * 1.38, 0.05]), 0.025, 8, K.steel);
}
/** A box of gear: cover, plugs, the plate that cools it, a grip to carry it by. */
export function box(m: Solid, t: Frame3, s: V3, q: Chance): void {
  const k = [K.blanket, K.blanket, K.white, K.white, K.alu, K.gold, K.blanket][q.i(7)]!, top = s[2] / 2, g: V3 = [s[0] * 0.2, s[1] * 0.36, top];
  m.block(t, s, 0.03 * Math.min(s[0], 1), k); m.slab(moved(t, [0, 0, -top - 0.03]), [s[0] * 1.08, s[1] * 1.08, 0.05], K.alu); rail(m, t, [-g[0], g[1], g[2]], g, Z);
  for (let i = 0, n = 1 + q.i(3); i < n; i++) { const x = -s[0] * 0.3 + i * 0.12, a = on(t, [x, -s[1] / 2, -top * 0.4]), b = on(t, [x + 0.1, -s[1] / 2 - 0.14, -top - 0.05]); m.sweep([a, add(between(a, b, 0.4), t.y, -0.08), b], 0.016, 6, K.dark); }
  if (q.u() < 0.3) m.turned(moved(t, [-s[0] * 0.2, -s[1] * 0.15, top]), [[s[0] * 0.14, 0], [s[0] * 0.14, 0.1], [0, 0.13]], 14, 0, TAU, 0.4, K.white);
}

/** A hull under pressure along z. `sides`: ports in its side, how far along and at what angle; `ends`: whether a port closes that end. */
export interface Hull { r: number; long: number; windows: number; boxes: number; ends: readonly [boolean, boolean]; sides: readonly (readonly [z: number, a: number])[] }
/** Shield plates that stand off the shell, ring frames, holds, cables, gear, windows. */
export function hull(m: Solid, t: Frame3, o: Hull, seed: number): void {
  const q = new Chance(seed, 1), { r, long: l } = o, cone = Math.min(r * 0.42, l * 0.2), pr = Math.min(Math.max(r * 0.46, HAND.hatch * 0.62), r * 0.8), seg = 72, P = (d: V3, k: number, z: number): V3 => on(t, add([0, 0, z], d, k));
  // Where the plates are too small to be seen apart, the shell takes their place and stuff.
  const plates = m.off < 0.03, skin = plates ? 0.97 * r : r + 0.036;
  m.turned(t, [[pr * 1.1, 0], [r * 0.8, cone * 0.35], [skin, cone * 0.9], [skin, l - cone * 0.9], [r * 0.8, l - cone * 0.35], [pr * 1.1, l]], seg, 0, TAU, 0.7, plates ? K.white : K.blanket);
  const n = Math.max(1, Math.round((l - 2 * cone) / 1.45)), w = (l - 2 * cone) / n, about = Math.round(TAU * r / 1.5);
  for (let i = 0; i < n; i++) for (let j = 0; j < about; j++) {
    const z = cone + i * w, a = TAU * j / about + (o.windows > 0 ? 0 : 0.1 * i), da = TAU / about, e = 0.01 / r, lift = 0.035 + 0.006 * q.u();
    if (q.u() < 0.015) continue;
    const k = q.u() < 0.1 ? K.white : K.blanket, rr = r + lift;
    if (!plates) continue;
    m.own = (i * 7 + j * 3) % 11 / 10;
    m.turned(t, [[r * 0.975, z + 0.012], [rr - 0.01, z + 0.012], [rr, z + 0.03], [rr + 0.004, z + w / 2], [rr, z + w - 0.03], [rr - 0.01, z + w - 0.012], [r * 0.975, z + w - 0.012]], 6, a + e, a + da - e, 0.5, k);
    for (const [sa, zz] of [[a + e * 4, z + 0.05], [a + da - e * 4, z + 0.05], [a + e * 4, z + w - 0.05], [a + da - e * 4, z + w - 0.05]] as const) m.rod(P(round(sa), rr - 0.01, zz), P(round(sa), rr + 0.012, zz), 0.014, 6, K.steel);
  }
  m.own = 0.5;
  for (const z of [cone * 0.95, l - cone * 0.95]) m.turned(t, [[r * 0.98, z - 0.06], [r * 1.045, z - 0.05], [r * 1.045, z + 0.05], [r * 0.98, z + 0.06]], seg, 0, TAU, 0.3, K.alu);
  for (let s = 0; s < 6; s++) {
    const c = round(TAU * (s + 0.25) / 6 + 0.2);
    for (let z = cone + 0.15; z < l - cone - 0.8;) { const g = HAND.gap * q.r(0.9, 1.5); if (q.u() < 0.8) rail(m, t, add([0, 0, z], c, r + 0.04), add([0, 0, z + g], c, r + 0.04), c); z += g + q.r(0.12, 0.5); }
    if (s % 2 === 0) for (const [e, zz] of [[1, cone], [-1, l - cone]] as const) rail(m, t, add([0, 0, zz - e * cone * 0.7], c, pr * 1.35), add([0, 0, zz - e * cone * 0.32], c, r * 0.9), add(c, Z, -e * 1.2));
  }
  for (const [a, k, w0] of [[4.35, K.alu, 0.32], [1.05, K.blanket, 0.22]] as const) {
    const c = round(a), e: V3 = [-c[1], c[0], 0];
    m.beam(P(c, r + 0.09, cone), P(c, r + 0.09, l - cone), w0, 0.09, way(t, c), k);
    for (let j = 0; j < 3; j++) {
      const p: V3[] = [], n = 14;
      for (let i = 0; i <= n; i++) { const z = cone * 0.6 + (l - 1.2 * cone) * i / n; p.push(on(t, add(add([0, 0, z], c, r + 0.07 + 0.012 * q.u()), e, w0 * 0.7 + 0.05 * j + 0.02 * q.g()))); }
      m.sweep(p, 0.014 + 0.005 * j, 6, j === 1 ? K.blanket : K.dark);
    }
  }
  for (let i = 0; i < o.boxes; i++) {
    const a = q.r(0, TAU), z = q.r(cone + 0.5, l - cone - 0.5), c = round(a);
    if (o.sides.some(s => Math.abs(s[0] - z) < pr + 0.7 && Math.cos(s[1] - a) > 0.4)) continue;
    const s: V3 = [q.r(0.4, 1.1), q.r(0.35, 0.8), q.r(0.18, 0.45)]; box(m, joined(t, face(add([0, 0, z], c, r + 0.09 + s[2] / 2), c, Z)), s, q);
  }
  for (let i = 0; i < o.windows; i++) { const c = round(Math.PI * (i % 2)); window(m, joined(t, face(add([0, 0, cone + (l - 2 * cone) * Math.max(0.2, (i / 2 + 0.5) % 1)], c, r + 0.06), c, Z)), 0.26, 1.9); }
  const ends = [face([0, 0, -0.05], [0, 0, -1], [1, 0, 0]), at([0, 0, l + 0.05])] as const;
  for (const i of [0, 1] as const) if (o.ends[i]) port(m, joined(t, ends[i]), pr); else m.turned(t, i ? [[pr * 1.1, l - 0.1], [pr * 1.1, l + 0.3]] : [[pr * 1.1, -0.3], [pr * 1.1, 0.1]], 40, 0, TAU, 0.4, K.alu);
  for (const [z, a] of o.sides) { const b = joined(t, face(add([0, 0, z], round(a), r + 0.3), round(a), Z)); m.turned(b, [[pr * 1.25, -0.5], [pr * 1.12, -0.05]], 40, 0, TAU, 0.4, K.white); port(m, b, pr); }
  for (let i = 0; i < 3; i++) {
    const c = round(q.r(0, TAU)), z = l - cone / 2;
    if (i === 0) { const b = P(c, r * 0.8, z), e = add(b, way(t, add([0, 0, 0.4], c, 0.9))); m.rod(b, e, 0.012, 5, K.steel); m.ball(e, 0.03, 6, K.white); }
    else m.rod(P(c, r, z - cone), P(c, r + 0.1, z - cone), 0.05, 10, K.dark);
  }
}

/** How long a wing of cells is along z, for `area` m2 and a breadth. */
export const wingLong = (area: number, wide: number) => area / (2 * (wide / 2 - 0.35));
/** A wing of cells along z from its hub: mast, two folded blankets, bars across both ends. The cells add up to `area`. */
export function wing(m: Solid, t: Frame3, area: number, wide: number, q: Chance): void {
  const w = wide / 2 - 0.35, l = wingLong(area, wide), n = m.off > 0.06 ? 1 : Math.round(l / 0.42), ph = l / n, P = (x: number, y: number, z: number) => on(t, [x, y, z]);
  m.rod(P(0, 0, -1.2), P(0, 0, 0.9), 0.42, 20, K.white); m.ring(moved(t, [0, 0, 0.9]), 0.42, 0.04, 20, 6, K.alu); m.truss(P(0, 0, 0.9), P(0, 0, l + 1.7), 0.36, Math.floor(l / 0.5), 0.013, t.y, K.steel);
  for (const z of [1.15, l + 1.65]) { m.block(moved(t, [0, 0, z]), [wide + 0.1, 0.2, 0.24], 0.03, K.blanket); m.beam(P(-wide / 2, 0.13, z), P(wide / 2, 0.13, z), 0.06, 0.06, t.z, K.alu); }
  for (const s of [-1, 1]) {
    const x0 = 0.35 * s, x1 = (0.35 + w) * s;
    for (let i = 0; i < n; i++) {
      const z = 1.38 + i * ph, a = n < 2 ? 0 : i % 2 ? -0.03 : 0.03, sag = 0.05 * Math.sin(Math.PI * i / n) + q.g() * 0.004, g = (x: number, y: number, z: number) => P(x, y + sag, z);
      m.own = q.u();
      // Cells look along +y, the film that carries them the other way.
      const cells = [g(x0, a, z), g(x0, -a, z + ph), g(x1, -a, z + ph), g(x1, a, z)] as const, back = cells.map(p => add(p, t.y, -0.006)) as [V3, V3, V3, V3];
      if (s > 0) { m.quad(...cells, K.cell); m.quad(back[3], back[2], back[1], back[0], K.amber); } else { m.quad(cells[3], cells[2], cells[1], cells[0], K.cell); m.quad(...back, K.amber); }
    }
    m.own = 0.5;
    for (const x of [x0, x1, (x0 + x1) / 2]) m.tube(P(x, -0.05, 1.2), P(x, -0.05, l + 1.6), 0.005, 4, K.steel);
    m.tube(P(0, 0, 0.4), P(wide / 2 * s, 0, 1.1), 0.03, 6, K.alu); m.tube(P(0, 0, l + 2.3), P(wide / 2 * s, 0, l + 1.7), 0.004, 4, K.steel);
  }
}
const FOLD = 0.1;
/** Leaves of a cooler, and each one's length, for `area` m2 of plate (one face). */
const leaves = (area: number, wide: number) => { const n = Math.max(1, Math.round(area / wide / 2.6)); return { n, l: area / wide / n }; };
export const coolerLong = (area: number, wide: number) => { const { n, l } = leaves(area, wide); return n * (l * Math.cos(FOLD) + 0.03); };
/** A cooler along z: hinged leaves held open by crossed arms, pipes over each hinge. */
export function cooler(m: Solid, t: Frame3, area: number, wide: number): void {
  const { n, l } = leaves(area, wide), P = (x: number, y: number, z: number) => on(t, [x, y, z]), step = l * Math.cos(FOLD) + 0.03;
  m.block(moved(t, [0, 0, -0.25]), [wide * 0.9, 0.5, 0.4], 0.05, K.blanket);
  for (let i = 0; i < n; i++) {
    const z = i * step, q = joined(t, { ...spun([1, 0, 0], i % 2 ? -FOLD : FOLD), p: [0, 0, z + l / 2 * Math.cos(FOLD)] });
    m.own = i * 0.618 % 1; m.block(q, [wide, 0.035, l], 0.008, K.cooler); m.own = 0.5;
    for (const x of [-wide / 2 - 0.02, wide / 2 + 0.02]) m.beam(on(q, [x, 0, -l / 2]), on(q, [x, 0, l / 2]), 0.05, 0.05, q.y, K.alu);
    for (const x of [-wide * 0.38, wide * 0.38]) m.ring(face(P(x, 0, z), t.x, t.z), 0.1, 0.018, 12, 6, K.steel);
    if (i + 1 < n) { m.beam(P(0, 0.14, z), P(0, -0.14, z + l), 0.05, 0.04, t.x, K.alu); m.beam(P(0.12, -0.14, z), P(0.12, 0.14, z + l), 0.05, 0.04, t.x, K.alu); }
  }
}
export function dish(m: Solid, t: Frame3, r: number): void {
  const p: Profile = Array.from({ length: 11 }, (_, i) => { const x = r * i / 10; return [x, x * x / (2.2 * r)] as const; }), f = on(t, [0, 0, r * 0.62]);
  m.turned(t, p, 36, 0, TAU, 1, K.white); m.ring(moved(t, [0, 0, r / 2.2]), r, 0.012 * Math.max(r, 1), 36, 6, K.alu);
  for (let i = 0; i < 3; i++) m.tube(on(t, add([0, 0, 0.64 * r / 2.2], round(TAU * i / 3), r * 0.8)), f, 0.012, 5, K.alu);
  m.rod(f, on(t, [0, 0, r / 2]), r * 0.08, 10, K.blanket); m.rod(on(t, [0, 0, -0.35 * r]), on(t, [0, 0, 0.02]), r * 0.1, 10, K.alu); m.block(moved(t, [0, 0, -0.4 * r]), [r * 0.3, r * 0.3, r * 0.3], 0.02, K.blanket);
}
/** An arm with joints, by way of its elbow. */
export function arm(m: Solid, p: readonly V3[], r: number): void {
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!, b = p[i + 1]!, d = unit(sub(b, a)); m.rod(add(a, d, 2 * r), add(b, d, -2 * r), r, 18, K.blanket);
    for (const f of [0.2, 0.5, 0.8]) { const c = between(a, b, f); m.rod(add(c, d, -0.03), add(c, d, 0.03), r * 1.12, 18, K.alu); }
  }
  const n = unit([0.3, 0.2, 1]), e = p[p.length - 1]!, d = unit(sub(e, p[p.length - 2]!));
  for (const q of p) m.rod(add(q, n, -1.7 * r), add(q, n, 1.7 * r), 1.35 * r, 16, K.white);
  m.cone(e, add(e, d, 3.5 * r), 1.1 * r, 0.8 * r, 16, true, K.alu);
}
export function tank(m: Solid, t: Frame3, r: number, l: number, k: Stuff): void {
  const p: [number, number][] = [];
  for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 * i / 8; p.push([r * Math.sin(a), r * 0.6 * (1 - Math.cos(a))]); }
  for (let i = 0; i <= 8; i++) { const a = Math.PI / 2 * i / 8; p.push([r * Math.cos(a), l - r * 0.6 * (1 - Math.sin(a))]); }
  m.turned(t, p, 40, 0, TAU, 0.8, k);
  for (const z of [r * 0.6, l - r * 0.6]) m.turned(t, [[r, z - 0.05], [r * 1.02, z - 0.04], [r * 1.02, z + 0.04], [r, z + 0.05]], 40, 0, TAU, 0.3, K.alu);
  m.rod(on(t, [0, 0, -0.2]), on(t, [0, 0, 0.05]), r * 0.2, 14, K.steel); m.sweep([on(t, [0, r * 0.2, -0.12]), on(t, [0, r * 1.08, 0]), on(t, [0, r * 1.08, l * 0.98])], 0.03 * Math.max(r, 0.7), 8, K.foil);
}
/** A small craft that has flown: a cabin with its burnt shield, a trunk, wings of cells or cells on the trunk. Its port is at 2.12 r. */
export function visitor(m: Solid, t: Frame3, r: number, wings: boolean, seed: number): void {
  const q = new Chance(seed, 7), T = (p: Profile, sides: number, soft: number, k: Stuff) => m.turned(t, p, sides, 0, TAU, soft, k);
  T([[r * 0.96, 0.24 * r], [r, 0.35 * r], [r * 0.98, 0.42 * r], [r * 0.52, 1.85 * r], [r * 0.42, 2.05 * r], [r * 0.36, 2.1 * r]], 48, 0.45, K.white); T([[r * 0.95, 0], [r * 0.96, 0.24 * r]], 48, 0.4, K.dark);
  T([[r * 0.93, -1.7 * r], [r * 0.93, 0]], 48, 0.4, wings ? K.blanket : K.cell); T([[r * 0.2, -1.6 * r], [r * 0.4, -1.8 * r], [r * 0.94, -1.78 * r], [r * 0.94, -1.7 * r]], 40, 0.4, K.alu); T([[r * 0.3, -2.3 * r], [r * 0.18, -1.9 * r], [r * 0.12, -1.7 * r]], 28, 0.7, K.dark);
  for (let i = 0; i < 4; i++) {
    const c = round(Math.PI / 2 * i + 0.785), b = joined(t, face(add([0, 0, 0.72 * r], c, r * 0.9), c, Z)); m.block(b, [0.5 * r, 0.32 * r, 0.12 * r], 0.03, K.white);
    for (const s of [-1, 1]) { const e = on(b, [0.12 * r * s, 0, 0.06 * r]); m.cone(e, add(e, unit(way(b, [0.4 * s, 0, 1])), 0.1 * r), 0.03 * r, 0.05 * r, 10, false, K.dark); }
  }
  for (const a of [-0.35, 0.35]) { const c = round(a); m.turned(joined(t, face(add([0, 0, 1.05 * r], c, r * 0.785), [c[0], c[1], 0.33], Z)), [[0.16 * r, 0], [0.13 * r, 0.02], [0, 0.02]], 24, 0, TAU, 0.5, K.dark); }
  if (wings) for (const s of [-1, 1]) {
    const b = joined(t, face([s * r * 0.93, 0, -0.9 * r], [s, 0, 0], Z)); m.rod(b.p, on(b, [0, 0, 0.5]), 0.05, 8, K.alu);
    for (let i = 0; i < 3; i++) { const z = 1.48 + i * 1.95; m.block(moved(b, [0, 0, z]), [1.7, 0.03, 1.85], 0.004, K.cell); m.slab(moved(b, [0, -0.03, z]), [1.6, 0.02, 0.05], K.alu); }
  }
  port(m, moved(t, [0, 0, 2.12 * r]), r * 0.34);
  for (let i = 0; i < 3; i++) { const c = round(q.r(0, TAU)); rail(m, t, add([0, 0, -1.2 * r], c, r * 0.95), add([0, 0, -0.7 * r], c, r * 0.95), c); }
}
/** A line that hangs a little from a to b. */
export const slack = (a: V3, b: V3, sag: V3, n = 8): V3[] => Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return add(between(a, b, u), sag, 4 * u * (1 - u)); });
