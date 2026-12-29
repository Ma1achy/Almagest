// Puts animals of life-core into a scene: grown skins are kept on disk, detail follows size on screen, materials come from the form's own pigments.
import { type Affine, Rand, type Scene, type V3, cross, unit } from '../plans/kit';
import { type Form, hipOf } from './form';
import type { Home } from '../../alien/old/life-core/genome';
import type { Ask, Skel } from './bones';
import { stand } from './bones';
import { type Hull, hull } from './body';
import { carry, coat, meshOf } from './carry';
import { aloft, moment, plan, stroll } from './move';
import { pigment, tones } from './paint';
const mem = new Map<string, Hull>();
/** The grown skin of a form, kept for the last few. */
export function grown(f: Form, seed: number, cell: number): Hull { const key = JSON.stringify([f, seed, cell.toFixed(6)]), h = mem.get(key) ?? hull(f, seed, cell); mem.delete(key); mem.set(key, h); if (mem.size > 2) mem.delete(mem.keys().next().value!); return h; }
/** An animal: its form at real size. */
export interface Beast { f: Form; seed: number; size: number }
export function hides(sc: Scene, b: Beast, glow: V3 | null = null): number[] {
  const f = b.f, k = f.hide, t = tones(f), id = `${b.seed}/${b.size.toFixed(3)}/${k.dark.toFixed(3)}/${k.warm.toFixed(3)}/${k.gloss.toFixed(2)}`, thin = pigment(0.05 + 0.35 * k.dark, 0.25 + 0.6 * k.warm, 0.5 * k.cool, 0.6), R = new Rand(b.seed + 19); for (let i = 0; i < 4; i++) R.u(); const hue = f.face.iris, iris: V3 = hue < 0.3 ? [0.36, 0.19, 0.05] : hue < 0.5 ? [0.30, 0.26, 0.09] : hue < 0.7 ? [0.10, 0.18, 0.14] : hue < 0.85 ? [0.14, 0.078, 0.045] : [0.24, 0.075, 0.045];
  return [sc.material('hide ' + id, () => ({ kind: 9, refl: [1, 1, 1], rough: 0.6, f0: 0.03, nv: k.scale, spot: k.gloss, bump: 1, moss: b.size, lichen: 0.0016 })),
    sc.material('web ' + id, () => ({ kind: 12, vein: 1, refl: f.ways.bag ? thin : t.base.map((v, i) => 0.6 * v + 0.4 * t.sign[i]!) as V3, tran: [Math.min(0.5, thin[0] * 0.95 + 0.06), thin[1] * 0.62, thin[2] * 0.42], rough: 0.5, f0: 0.03, nv: k.scale, spot: k.gloss, bump: 0.6, moss: b.size, lichen: 0.001 })),
    sc.material('horn ' + id, () => ({ kind: 9, refl: [1, 1, 1], rough: 0.5, f0: 0.04, nv: k.scale * 0.5, spot: 0.75, bump: 0.8, moss: b.size, lichen: 0.001 })),
    sc.material('eye ' + id, () => ({ kind: 10, refl: iris, tran: iris.map((v, i) => Math.min(0.6, v * [1.5, 1.7, 1.2][i]!)) as V3, rough: 0.08, f0: 0.03, nv: f.face.pupil, spot: 0.5, vein: 1 })),
    sc.material('frond ' + id, () => ({ kind: 0, refl: pigment(0.42, 0.95, 0.75, 0.6, 0.5), tran: [0.085, 0.15, 0.018], rough: 0.55, f0: 0.035, vein: 2, nv: 5, spot: 0.35 })),
    sc.material('spark ' + id, () => ({ kind: 0, refl: [0.4, 0.42, 0.4], tran: [0.2, 0.2, 0.2], rough: 0.4, ...(glow ? { emit: glow } : {}) })), sc.material('hair', () => ({ kind: 11, refl: [1, 1, 1], rough: 0.4 })), sc.material('bag ' + id, () => ({ kind: 12, vein: 0, refl: [1, 1, 1], tran: [0.46, 0.40, 0.32], rough: 0.5, f0: 0.03, nv: k.scale, spot: 0.55, bump: 0.7, moss: b.size, lichen: 0.002 }))]; }
/** Matrix for a body at p that faces fwd with its back toward up. */
export const place = (p: V3, fwd: V3, s: number, up: V3 = [0, 0, 1]): Affine => { const y = unit(cross(up, fwd)), z = cross(fwd, y); return [fwd[0] * s, y[0] * s, z[0] * s, p[0], fwd[1] * s, y[1] * s, z[1] * s, p[1], fwd[2] * s, y[2] * s, z[2] * s, p[2]]; };
/** Cell of the skin for a body this many pixels long, and how many hairs. */
export const detail = (px: number): { cell: number; hairs: number } => ({ cell: px > 1000 ? 1 / 250 : px > 450 ? 1 / 190 : px > 200 ? 1 / 135 : px > 90 ? 1 / 85 : px > 40 ? 1 / 48 : 1 / 22, hairs: px > 900 ? 420000 : px > 420 ? 200000 : px > 160 ? 60000 : px > 70 ? 14000 : 0 });
export interface Shown { sk: Skel; tri: number; hairs: number }
/** An animal in a pose, dressed, in body lengths. cell: of its skin, over its length; wide: least width of a hair, body lengths. */
export function show(sc: Scene, b: Beast, ask: Ask & { breath?: number; sway?: V3 }, o: { cell: number; glow?: V3 | null; hairs: number; wide: number }): Shown { const H = grown(b.f, b.seed, o.cell), sk = stand(b.f, ask), P = carry(H, sk, { breath: ask.breath, sway: ask.sway }), m = hides(sc, b, o.glow ?? null), M = meshOf(H, P, m), hair = coat(H, P, b.seed, o.hairs, o.wide); sc.add(M); if (hair) sc.rods.push({ ...hair, hold: new Float32Array(0), mat: m[6]! }); return { sk, tri: M.nt, hairs: hair?.n ?? 0 }; }
/** A pose that suits the body: walkers in a stride, fliers on the wing, leapers pushing off. */
export function living(f: Form, size: number, mass: number, seed: number, h: Home, t = 1.7): Ask & { breath?: number } { if (f.reach.some(l => l.web > 0.5)) return aloft(f, size, h, mass, t, { power: 0.7, bank: 0.12, seed }); if (!f.reach.some(l => l.load > 0.5)) return { lag: (i, s) => [0.25 * s * Math.sin(i * 1.7 + s * 3), 0.15 * s * Math.sin(i + 2 * s)] }; const hip = hipOf(f) * size, v = Math.sqrt((f.ways.hop ? 0.5 : 0.14) * 9.81 * h.g * hip), G = plan(f, size, h, stroll(f.ways.sit > 0.5 ? 0 : v, 6), () => 0, seed); return moment(G, mass, t + (seed % 7) * 0.13).ask; }
