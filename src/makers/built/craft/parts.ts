// source: cloud/space-stations 1352827d9 space-builders/src/parts.rs
import {
  Chance, Solid, TAU, add, frameAt, between, face, moved, transformPoint, round, spun, sub, joined, times, unit, way,
  type Frame3, type Profile,
} from './solid';
import type { Vector3 } from '../../../core/physics/matter/types';
import { STUFF_INDEX, type Stuff } from './stuff';

// source: crew body stature 1.7 m
export const HAND = { grip: 0.0175, gap: 0.714, hatch: 1.045 } as const;
const Z: Vector3 = [0, 0, 1];

export function rail(m: Solid, t: Frame3, a: Vector3, b: Vector3, out: Vector3): void {
  const lift = times(unit(out), 0.07);
  const p = transformPoint(t, add(a, lift));
  const q = transformPoint(t, add(b, lift));
  const u = unit(way(t, out));
  const d = unit(sub(q, p));
  m.beam(p, q, HAND.grip * 2, HAND.grip * 1.1, u, STUFF_INDEX.yellow);
  for (const [e0, s] of [[a, 1], [b, -1]] as const) {
    const e = add(transformPoint(t, e0), d, 0.03 * s);
    m.beam(e, add(e, u, 0.075), 0.035, 0.022, d, STUFF_INDEX.alu);
    m.slab(face(add(e, u, 0.006), u, d), [0.1, 0.06, 0.012], STUFF_INDEX.alu);
  }
}

export function port(m: Solid, t: Frame3, r: number): void {
  const P = (x: number, y: number, z: number) => transformPoint(t, [x, y, z]);
  m.turned(t, [[r * 1.12, -0.25], [r * 1.12, 0], [r * 1.06, 0.05], [r * 0.97, 0.05], [r * 0.95, -0.03], [r * 0.8, -0.06]], 40, 0, TAU, 0.4, STUFF_INDEX.alu);
  m.ring(moved(t, [0, 0, 0.055]), r * 1.01, 0.012, 40, 6, STUFF_INDEX.rubber);
  for (let i = 0; i < 16; i++) {
    const p = add(times(round(TAU * (i + 0.5) / 16), r * 1.09), Z, 0.02);
    m.rod(transformPoint(t, p), transformPoint(t, add(p, Z, 0.05)), 0.016, 6, STUFF_INDEX.steel);
  }
  m.turned(t, [[r * 0.8, -0.06], [r * 0.72, -0.02], [r * 0.3, 0.02], [0, 0.03]], 32, 0, TAU, 0.5, STUFF_INDEX.white);
  const pane = moved(t, [r * 0.33, 0, 0.02]);
  m.turned(pane, [[0.1, 0.014], [0, 0.014]], 32, 0, TAU, 0.5, STUFF_INDEX.glass);
  m.ring(pane, 0.115, 0.018, 48, 12, STUFF_INDEX.alu);
  for (let i = 0; i < 8; i++) {
    const a = TAU * i / 8;
    const x = r * 0.33 + 0.145 * Math.cos(a);
    const y = 0.145 * Math.sin(a);
    m.rod(P(x, y, 0.012), P(x, y, 0.03), 0.009, 8, STUFF_INDEX.steel);
  }
  for (let i = 0; i < 12; i++) {
    const d = round(TAU * (i + 0.5) / 12);
    const o: Frame3 = { x: way(t, d), y: way(t, [-d[1], d[0], 0]), z: t.z, p: transformPoint(t, times(d, r * 0.755)) };
    m.block(o, [r * 0.1, 0.055, 0.045], 0.008, STUFF_INDEX.steel);
    m.rod(transformPoint(o, [-0.01, 0, 0.02]), transformPoint(o, [-0.01, 0, 0.045]), 0.012, 8, STUFF_INDEX.alu);
  }
  for (const a of [0.9, 2.2, 4.1, 5.4]) {
    const d = round(a);
    m.tube(transformPoint(t, add([-r * 0.2, 0, 0.03], d, 0.04)), transformPoint(t, add([0, 0, 0.02], d, r * 0.7)), 0.008, 6, STUFF_INDEX.alu);
  }
  m.rod(P(-0.1, r * 0.42, 0), P(-0.1, r * 0.42, 0.05), 0.03, 16, STUFF_INDEX.alu);
  m.turned(moved(t, [-0.1, r * 0.42, 0.05]), [[0.036, 0], [0.036, 0.015], [0, 0.02]], 12, 0, TAU, 0.3, STUFF_INDEX.yellow);
  for (const y of [-0.12, 0.12]) {
    m.block(moved(t, [-r * 0.86, y, 0.03]), [0.12, 0.05, 0.06], 0.01, STUFF_INDEX.alu);
  }
  m.rod(P(-r * 0.86, -0.17, 0.06), P(-r * 0.86, 0.17, 0.06), 0.016, 10, STUFF_INDEX.steel);
  m.ring(moved(t, [-r * 0.2, 0, 0.1]), r * 0.16, 0.014, 48, 10, STUFF_INDEX.steel);
  for (let k = 0; k < 3; k++) {
    const c: Vector3 = [-r * 0.2, 0, 0.1];
    m.rod(transformPoint(t, c), transformPoint(t, add(c, round(TAU * k / 3), r * 0.16)), 0.008, 8, STUFF_INDEX.steel);
  }
  m.rod(P(-r * 0.2, 0, 0), P(-r * 0.2, 0, 0.1), 0.02, 8, STUFF_INDEX.steel);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 2 * k + 0.4;
    rail(m, t, times(round(a), r * 0.5), times(round(a + 0.7), r * 0.5), Z);
  }
}

export function window(m: Solid, t: Frame3, r: number, lid: number): void {
  m.turned(t, [[r * 1.35, -0.12], [r * 1.35, 0.03], [r * 1.22, 0.06], [r * 1.02, 0.06], [r, 0], [r, -0.3]], 32, 0, TAU, 0.35, STUFF_INDEX.alu);
  m.turned(moved(t, [0, 0, 0.01]), [[r, 0], [0, 0]], 32, 0, TAU, 0.5, STUFF_INDEX.glass);
  const q = joined({ ...spun(t.x, lid), p: transformPoint(t, [0, r * 1.38, 0.05]) }, { ...t, p: [0, 0, 0] });
  m.turned(moved(q, [0, -r * 1.3, 0.03]), [[0, 0], [r * 1.28, 0], [r * 1.28, 0.02], [r * 1.2, 0.05], [0, 0.05]], 32, 0, TAU, 0.4, STUFF_INDEX.blanket);
  m.rod(transformPoint(t, [-0.12, r * 1.38, 0.05]), transformPoint(t, [0.12, r * 1.38, 0.05]), 0.025, 8, STUFF_INDEX.steel);
}

export function box(m: Solid, t: Frame3, s: Vector3, q: Chance): void {
  const palette = [STUFF_INDEX.blanket, STUFF_INDEX.blanket, STUFF_INDEX.white, STUFF_INDEX.white, STUFF_INDEX.alu, STUFF_INDEX.gold, STUFF_INDEX.blanket];
  const k = palette[q.i(7)]!;
  const top = s[2] / 2;
  const g: Vector3 = [s[0] * 0.2, s[1] * 0.36, top];
  m.block(t, s, 0.03 * Math.min(s[0], 1), k);
  m.slab(moved(t, [0, 0, -top - 0.03]), [s[0] * 1.08, s[1] * 1.08, 0.05], STUFF_INDEX.alu);
  rail(m, t, [-g[0], g[1], g[2]], g, Z);
  for (let i = 0, n = 1 + q.i(3); i < n; i++) {
    const x = -s[0] * 0.3 + i * 0.12;
    const a = transformPoint(t, [x, -s[1] / 2, -top * 0.4]);
    const b = transformPoint(t, [x + 0.1, -s[1] / 2 - 0.14, -top - 0.05]);
    m.sweep([a, add(between(a, b, 0.4), t.y, -0.08), b], 0.016, 6, STUFF_INDEX.dark);
  }
  if (q.u() < 0.3) {
    m.turned(moved(t, [-s[0] * 0.2, -s[1] * 0.15, top]), [[s[0] * 0.14, 0], [s[0] * 0.14, 0.1], [0, 0.13]], 14, 0, TAU, 0.4, STUFF_INDEX.white);
  }
}

export interface Hull {
  r: number;
  long: number;
  windows: number;
  boxes: number;
  ends: readonly [boolean, boolean];
  sides: readonly (readonly [z: number, a: number])[];
}

export function hull(m: Solid, t: Frame3, o: Hull, seed: number): void {
  const q = new Chance(seed, 1);
  const { r, long: l } = o;
  const cone = Math.min(r * 0.42, l * 0.2);
  const pr = Math.min(Math.max(r * 0.46, HAND.hatch * 0.62), r * 0.8);
  const seg = 72;
  const P = (d: Vector3, k: number, z: number): Vector3 => transformPoint(t, add([0, 0, z], d, k));
  const plates = m.off < 0.03;
  const skin = plates ? 0.97 * r : r + 0.036;
  m.turned(
    t,
    [[pr * 1.1, 0], [r * 0.8, cone * 0.35], [skin, cone * 0.9], [skin, l - cone * 0.9], [r * 0.8, l - cone * 0.35], [pr * 1.1, l]],
    seg, 0, TAU, 0.7,
    plates ? STUFF_INDEX.white : STUFF_INDEX.blanket
  );
  const n = Math.max(1, Math.round((l - 2 * cone) / 1.45));
  const w = (l - 2 * cone) / n;
  const about = Math.round(TAU * r / 1.5);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < about; j++) {
      const z = cone + i * w;
      const a = TAU * j / about + (o.windows > 0 ? 0 : 0.1 * i);
      const da = TAU / about;
      const e = 0.01 / r;
      const lift = 0.035 + 0.006 * q.u();
      if (q.u() < 0.015) continue;
      const k = q.u() < 0.1 ? STUFF_INDEX.white : STUFF_INDEX.blanket;
      const rr = r + lift;
      if (!plates) continue;
      m.own = (i * 7 + j * 3) % 11 / 10;
      const panelProfile: Profile = [
        [r * 0.975, z + 0.012], [rr - 0.01, z + 0.012], [rr, z + 0.03], [rr + 0.004, z + w / 2],
        [rr, z + w - 0.03], [rr - 0.01, z + w - 0.012], [r * 0.975, z + w - 0.012],
      ];
      m.turned(t, panelProfile, 6, a + e, a + da - e, 0.5, k);
      const pins = [[a + e * 4, z + 0.05], [a + da - e * 4, z + 0.05], [a + e * 4, z + w - 0.05], [a + da - e * 4, z + w - 0.05]] as const;
      for (const [sa, zz] of pins) {
        m.rod(P(round(sa), rr - 0.01, zz), P(round(sa), rr + 0.012, zz), 0.014, 6, STUFF_INDEX.steel);
      }
    }
  }
  m.own = 0.5;
  for (const z of [cone * 0.95, l - cone * 0.95]) {
    m.turned(t, [[r * 0.98, z - 0.06], [r * 1.045, z - 0.05], [r * 1.045, z + 0.05], [r * 0.98, z + 0.06]], seg, 0, TAU, 0.3, STUFF_INDEX.alu);
  }
  for (let s = 0; s < 6; s++) {
    const c = round(TAU * (s + 0.25) / 6 + 0.2);
    for (let z = cone + 0.15; z < l - cone - 0.8;) {
      const g = HAND.gap * q.r(0.9, 1.5);
      if (q.u() < 0.8) rail(m, t, add([0, 0, z], c, r + 0.04), add([0, 0, z + g], c, r + 0.04), c);
      z += g + q.r(0.12, 0.5);
    }
    if (s % 2 === 0) {
      for (const [e, zz] of [[1, cone], [-1, l - cone]] as const) {
        rail(m, t, add([0, 0, zz - e * cone * 0.7], c, pr * 1.35), add([0, 0, zz - e * cone * 0.32], c, r * 0.9), add(c, Z, -e * 1.2));
      }
    }
  }
  for (const [a, k, w0] of [[4.35, STUFF_INDEX.alu, 0.32], [1.05, STUFF_INDEX.blanket, 0.22]] as const) {
    const c = round(a);
    const e: Vector3 = [-c[1], c[0], 0];
    m.beam(P(c, r + 0.09, cone), P(c, r + 0.09, l - cone), w0, 0.09, way(t, c), k);
    for (let j = 0; j < 3; j++) {
      const p: Vector3[] = [];
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const z = cone * 0.6 + (l - 1.2 * cone) * i / steps;
        const radial = add([0, 0, z], c, r + 0.07 + 0.012 * q.u());
        p.push(transformPoint(t, add(radial, e, w0 * 0.7 + 0.05 * j + 0.02 * q.g())));
      }
      m.sweep(p, 0.014 + 0.005 * j, 6, j === 1 ? STUFF_INDEX.blanket : STUFF_INDEX.dark);
    }
  }
  for (let i = 0; i < o.boxes; i++) {
    const a = q.r(0, TAU);
    const z = q.r(cone + 0.5, l - cone - 0.5);
    const c = round(a);
    if (o.sides.some(s => Math.abs(s[0] - z) < pr + 0.7 && Math.cos(s[1] - a) > 0.4)) continue;
    const s: Vector3 = [q.r(0.4, 1.1), q.r(0.35, 0.8), q.r(0.18, 0.45)];
    box(m, joined(t, face(add([0, 0, z], c, r + 0.09 + s[2] / 2), c, Z)), s, q);
  }
  for (let i = 0; i < o.windows; i++) {
    const c = round(Math.PI * (i % 2));
    const wz = cone + (l - 2 * cone) * Math.max(0.2, (i / 2 + 0.5) % 1);
    window(m, joined(t, face(add([0, 0, wz], c, r + 0.06), c, Z)), 0.26, 1.9);
  }
  const ends = [face([0, 0, -0.05], [0, 0, -1], [1, 0, 0]), frameAt([0, 0, l + 0.05])] as const;
  for (const i of [0, 1] as const) {
    if (o.ends[i]) port(m, joined(t, ends[i]), pr);
    else m.turned(t, i ? [[pr * 1.1, l - 0.1], [pr * 1.1, l + 0.3]] : [[pr * 1.1, -0.3], [pr * 1.1, 0.1]], 40, 0, TAU, 0.4, STUFF_INDEX.alu);
  }
  for (const [z, a] of o.sides) {
    const b = joined(t, face(add([0, 0, z], round(a), r + 0.3), round(a), Z));
    m.turned(b, [[pr * 1.25, -0.5], [pr * 1.12, -0.05]], 40, 0, TAU, 0.4, STUFF_INDEX.white);
    port(m, b, pr);
  }
  for (let i = 0; i < 3; i++) {
    const c = round(q.r(0, TAU));
    const z = l - cone / 2;
    if (i === 0) {
      const b = P(c, r * 0.8, z);
      const e = add(b, way(t, add([0, 0, 0.4], c, 0.9)));
      m.rod(b, e, 0.012, 5, STUFF_INDEX.steel);
      m.ball(e, 0.03, 6, STUFF_INDEX.white);
    } else {
      m.rod(P(c, r, z - cone), P(c, r + 0.1, z - cone), 0.05, 10, STUFF_INDEX.dark);
    }
  }
}

export const wingLong = (areaM2: number, wideM: number) => areaM2 / (2 * (wideM / 2 - 0.35));

export function wing(m: Solid, t: Frame3, area: number, wide: number, q: Chance): void {
  const w = wide / 2 - 0.35;
  const l = wingLong(area, wide);
  const n = m.off > 0.06 ? 1 : Math.round(l / 0.42);
  const ph = l / n;
  const P = (x: number, y: number, z: number) => transformPoint(t, [x, y, z]);
  m.rod(P(0, 0, -1.2), P(0, 0, 0.9), 0.42, 20, STUFF_INDEX.white);
  m.ring(moved(t, [0, 0, 0.9]), 0.42, 0.04, 20, 6, STUFF_INDEX.alu);
  m.truss(P(0, 0, 0.9), P(0, 0, l + 1.7), 0.36, Math.floor(l / 0.5), 0.013, t.y, STUFF_INDEX.steel);
  for (const z of [1.15, l + 1.65]) {
    m.block(moved(t, [0, 0, z]), [wide + 0.1, 0.2, 0.24], 0.03, STUFF_INDEX.blanket);
    m.beam(P(-wide / 2, 0.13, z), P(wide / 2, 0.13, z), 0.06, 0.06, t.z, STUFF_INDEX.alu);
  }
  for (const s of [-1, 1]) {
    const x0 = 0.35 * s;
    const x1 = (0.35 + w) * s;
    for (let i = 0; i < n; i++) {
      const z = 1.38 + i * ph;
      const a = n < 2 ? 0 : i % 2 ? -0.03 : 0.03;
      const sag = 0.05 * Math.sin(Math.PI * i / n) + q.g() * 0.004;
      const g = (x: number, y: number, gz: number) => P(x, y + sag, gz);
      m.own = q.u();
      const cells = [g(x0, a, z), g(x0, -a, z + ph), g(x1, -a, z + ph), g(x1, a, z)] as const;
      const back = cells.map(p => add(p, t.y, -0.006)) as [Vector3, Vector3, Vector3, Vector3];
      if (s > 0) {
        m.quad(...cells, STUFF_INDEX.cell);
        m.quad(back[3], back[2], back[1], back[0], STUFF_INDEX.amber);
      } else {
        m.quad(cells[3], cells[2], cells[1], cells[0], STUFF_INDEX.cell);
        m.quad(...back, STUFF_INDEX.amber);
      }
    }
    m.own = 0.5;
    for (const x of [x0, x1, (x0 + x1) / 2]) m.tube(P(x, -0.05, 1.2), P(x, -0.05, l + 1.6), 0.005, 4, STUFF_INDEX.steel);
    m.tube(P(0, 0, 0.4), P(wide / 2 * s, 0, 1.1), 0.03, 6, STUFF_INDEX.alu);
    m.tube(P(0, 0, l + 2.3), P(wide / 2 * s, 0, l + 1.7), 0.004, 4, STUFF_INDEX.steel);
  }
}

const FOLD = 0.1;
const leaves = (areaM2: number, wideM: number) => {
  const n = Math.max(1, Math.round(areaM2 / wideM / 2.6));
  return { n, l: areaM2 / wideM / n };
};
export const coolerLong = (area: number, wide: number) => {
  const { n, l } = leaves(area, wide);
  return n * (l * Math.cos(FOLD) + 0.03);
};

export function cooler(m: Solid, t: Frame3, area: number, wide: number): void {
  const { n, l } = leaves(area, wide);
  const P = (x: number, y: number, z: number) => transformPoint(t, [x, y, z]);
  const step = l * Math.cos(FOLD) + 0.03;
  m.block(moved(t, [0, 0, -0.25]), [wide * 0.9, 0.5, 0.4], 0.05, STUFF_INDEX.blanket);
  for (let i = 0; i < n; i++) {
    const z = i * step;
    const q = joined(t, { ...spun([1, 0, 0], i % 2 ? -FOLD : FOLD), p: [0, 0, z + l / 2 * Math.cos(FOLD)] });
    m.own = i * 0.618 % 1;
    m.block(q, [wide, 0.035, l], 0.008, STUFF_INDEX.cooler);
    m.own = 0.5;
    for (const x of [-wide / 2 - 0.02, wide / 2 + 0.02]) {
      m.beam(transformPoint(q, [x, 0, -l / 2]), transformPoint(q, [x, 0, l / 2]), 0.05, 0.05, q.y, STUFF_INDEX.alu);
    }
    for (const x of [-wide * 0.38, wide * 0.38]) {
      m.ring(face(P(x, 0, z), t.x, t.z), 0.1, 0.018, 12, 6, STUFF_INDEX.steel);
    }
    if (i + 1 < n) {
      m.beam(P(0, 0.14, z), P(0, -0.14, z + l), 0.05, 0.04, t.x, STUFF_INDEX.alu);
      m.beam(P(0.12, -0.14, z), P(0.12, 0.14, z + l), 0.05, 0.04, t.x, STUFF_INDEX.alu);
    }
  }
}

export function dish(m: Solid, t: Frame3, r: number): void {
  const p: Profile = Array.from({ length: 11 }, (_, i) => {
    const x = r * i / 10;
    return [x, x * x / (2.2 * r)] as const;
  });
  const f = transformPoint(t, [0, 0, r * 0.62]);
  m.turned(t, p, 36, 0, TAU, 1, STUFF_INDEX.white);
  m.ring(moved(t, [0, 0, r / 2.2]), r, 0.012 * Math.max(r, 1), 36, 6, STUFF_INDEX.alu);
  for (let i = 0; i < 3; i++) {
    m.tube(transformPoint(t, add([0, 0, 0.64 * r / 2.2], round(TAU * i / 3), r * 0.8)), f, 0.012, 5, STUFF_INDEX.alu);
  }
  m.rod(f, transformPoint(t, [0, 0, r / 2]), r * 0.08, 10, STUFF_INDEX.blanket);
  m.rod(transformPoint(t, [0, 0, -0.35 * r]), transformPoint(t, [0, 0, 0.02]), r * 0.1, 10, STUFF_INDEX.alu);
  m.block(moved(t, [0, 0, -0.4 * r]), [r * 0.3, r * 0.3, r * 0.3], 0.02, STUFF_INDEX.blanket);
}

export function arm(m: Solid, p: readonly Vector3[], r: number): void {
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!;
    const b = p[i + 1]!;
    const d = unit(sub(b, a));
    m.rod(add(a, d, 2 * r), add(b, d, -2 * r), r, 18, STUFF_INDEX.blanket);
    for (const f of [0.2, 0.5, 0.8]) {
      const c = between(a, b, f);
      m.rod(add(c, d, -0.03), add(c, d, 0.03), r * 1.12, 18, STUFF_INDEX.alu);
    }
  }
  const n = unit([0.3, 0.2, 1]);
  const e = p[p.length - 1]!;
  const d = unit(sub(e, p[p.length - 2]!));
  for (const q of p) m.rod(add(q, n, -1.7 * r), add(q, n, 1.7 * r), 1.35 * r, 16, STUFF_INDEX.white);
  m.cone(e, add(e, d, 3.5 * r), 1.1 * r, 0.8 * r, 16, true, STUFF_INDEX.alu);
}

export function tank(m: Solid, t: Frame3, r: number, l: number, k: Stuff): void {
  const p: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 * i / 8;
    p.push([r * Math.sin(a), r * 0.6 * (1 - Math.cos(a))]);
  }
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 * i / 8;
    p.push([r * Math.cos(a), l - r * 0.6 * (1 - Math.sin(a))]);
  }
  m.turned(t, p, 40, 0, TAU, 0.8, k);
  for (const z of [r * 0.6, l - r * 0.6]) {
    m.turned(t, [[r, z - 0.05], [r * 1.02, z - 0.04], [r * 1.02, z + 0.04], [r, z + 0.05]], 40, 0, TAU, 0.3, STUFF_INDEX.alu);
  }
  m.rod(transformPoint(t, [0, 0, -0.2]), transformPoint(t, [0, 0, 0.05]), r * 0.2, 14, STUFF_INDEX.steel);
  const pipe = [
    transformPoint(t, [0, r * 0.2, -0.12]),
    transformPoint(t, [0, r * 1.08, 0]),
    transformPoint(t, [0, r * 1.08, l * 0.98]),
  ];
  m.sweep(pipe, 0.03 * Math.max(r, 0.7), 8, STUFF_INDEX.foil);
}

export function visitor(m: Solid, t: Frame3, r: number, wings: boolean, seed: number): void {
  const q = new Chance(seed, 7);
  const T = (p: Profile, sides: number, soft: number, k: Stuff) => m.turned(t, p, sides, 0, TAU, soft, k);
  T([[r * 0.96, 0.24 * r], [r, 0.35 * r], [r * 0.98, 0.42 * r], [r * 0.52, 1.85 * r], [r * 0.42, 2.05 * r], [r * 0.36, 2.1 * r]], 48, 0.45, STUFF_INDEX.white);
  T([[r * 0.95, 0], [r * 0.96, 0.24 * r]], 48, 0.4, STUFF_INDEX.dark);
  T([[r * 0.93, -1.7 * r], [r * 0.93, 0]], 48, 0.4, wings ? STUFF_INDEX.blanket : STUFF_INDEX.cell);
  T([[r * 0.2, -1.6 * r], [r * 0.4, -1.8 * r], [r * 0.94, -1.78 * r], [r * 0.94, -1.7 * r]], 40, 0.4, STUFF_INDEX.alu);
  T([[r * 0.3, -2.3 * r], [r * 0.18, -1.9 * r], [r * 0.12, -1.7 * r]], 28, 0.7, STUFF_INDEX.dark);
  for (let i = 0; i < 4; i++) {
    const c = round(Math.PI / 2 * i + 0.785);
    const b = joined(t, face(add([0, 0, 0.72 * r], c, r * 0.9), c, Z));
    m.block(b, [0.5 * r, 0.32 * r, 0.12 * r], 0.03, STUFF_INDEX.white);
    for (const s of [-1, 1]) {
      const e = transformPoint(b, [0.12 * r * s, 0, 0.06 * r]);
      m.cone(e, add(e, unit(way(b, [0.4 * s, 0, 1])), 0.1 * r), 0.03 * r, 0.05 * r, 10, false, STUFF_INDEX.dark);
    }
  }
  for (const a of [-0.35, 0.35]) {
    const c = round(a);
    const frame = joined(t, face(add([0, 0, 1.05 * r], c, r * 0.785), [c[0], c[1], 0.33], Z));
    m.turned(frame, [[0.16 * r, 0], [0.13 * r, 0.02], [0, 0.02]], 24, 0, TAU, 0.5, STUFF_INDEX.dark);
  }
  if (wings) {
    for (const s of [-1, 1]) {
      const b = joined(t, face([s * r * 0.93, 0, -0.9 * r], [s, 0, 0], Z));
      m.rod(b.p, transformPoint(b, [0, 0, 0.5]), 0.05, 8, STUFF_INDEX.alu);
      for (let i = 0; i < 3; i++) {
        const z = 1.48 + i * 1.95;
        m.block(moved(b, [0, 0, z]), [1.7, 0.03, 1.85], 0.004, STUFF_INDEX.cell);
        m.slab(moved(b, [0, -0.03, z]), [1.6, 0.02, 0.05], STUFF_INDEX.alu);
      }
    }
  }
  port(m, moved(t, [0, 0, 2.12 * r]), r * 0.34);
  for (let i = 0; i < 3; i++) {
    const c = round(q.r(0, TAU));
    rail(m, t, add([0, 0, -1.2 * r], c, r * 0.95), add([0, 0, -0.7 * r], c, r * 0.95), c);
  }
}

export const slack = (a: Vector3, b: Vector3, sag: Vector3, n = 8): Vector3[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n;
    return add(between(a, b, u), sag, 4 * u * (1 - u));
  });
