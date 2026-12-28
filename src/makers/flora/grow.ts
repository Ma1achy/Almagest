import { type Vector3, Mesh, TAU, len, mad, mix, noise, sat, smooth, sub, tube, unit } from './kit';
import { type Skin, bark, blotches, flutes } from './bark';
import { type Skel, type Species, mainKid } from './growth/grow';
export { type Place, type ShootAt, type Species, Skel, grow, sizeAt, leafArea } from './growth/grow';
const OAK = { deep: 1, moss: 0.32 };
type Metres = number;
type Radians = number;
export interface WoodOptions {
  fine?: Metres;
  note?: (corner: number, s: Skin) => void;
  skin?: (angleRad: Radians, heightM: Metres, halfWidthM: Metres) => Skin;
  seed?: number;
  cut?: Metres;
  cell?: Metres;
  P?: Vector3[];
  deadMat?: number;
  top?: Metres;
}
export function wood(S: Species, K: Skel, mat: number, level: number, o: WoodOptions = {}, M = new Mesh()): Mesh {
  const P = o.P ?? K.P, kid = mainKid(K), start: number[] = [], per = o.cell ?? 1, cut = o.cut ?? [0, 0.006, 0.02, 0.05][level]!; for (let i = 0; i < K.n; i++) { const u = K.up[i]!; if (u < 0 || kid[u] !== i) start.push(i); }
  const ribs = S.form === 'column' ? 16 : 0, fl = S.flare ?? 1.1, lob = 5 + (S.H % 3 | 0);
  for (const s of start) { if ((K.r[s]! < cut || K.r[s]! < 0) && K.up[s]! >= 0) continue; let pts: Vector3[] = [], rad: number[] = []; const u = K.up[s]!; let dead = K.dead[s]!; if (u >= 0) { const d = unit(sub(P[s]!, P[u]!)); pts.push(mad(P[u]!, d, Math.min(K.r[u]! * 0.3, 0.3 * len(sub(P[s]!, P[u]!))))); rad.push(Math.min(K.r[u]! * 0.94, K.r[s]! * (ribs ? 0.8 : 1.75))); } for (let i = s; i >= 0; i = kid[i]!) { if (K.r[i]! < cut * 0.6 || K.r[i]! < 0) break; pts.push(P[i]!); rad.push(K.r[i]! * (i === s && u >= 0 && !ribs ? 1.12 : 1)); } if (pts.length < 2) continue;
    const r0 = Math.max(rad[0]!, rad[1]!), main = u < 0, thick = r0 > 0.05; if (level === 0 && thick) { [pts, rad] = finer(pts, rad, main && o.fine ? 6 : 2); } if (main && o.fine && o.top) { [pts, rad] = split(pts, rad, o.fine, o.top); } if (level > 0 && pts.length > 5) { const st = level === 1 ? 2 : 4, keep = (_: unknown, i: number, a: unknown[]) => i % st === 0 || i === a.length - 1; pts = pts.filter(keep); rad = rad.filter(keep); }
    const circ = TAU * r0, reps = Math.max(1, Math.round(circ / per)), sides = ribs ? [160, 48, 16, 8][level]! : main && o.fine ? Math.max(3, Math.min(900, Math.round(circ / o.fine))) : [Math.min(40, 5 + Math.round(r0 * 90)), Math.min(12, 4 + Math.round(r0 * 30)), 4, 3][level]!, top0 = pts[0]![2];
    const vs = pts.map(p => p[2] - top0), arc = [0]; for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)) / per); tube(M, pts, rad, sides, dead && o.deadMat !== undefined ? o.deadMat : mat, { reps, per, cap: ribs > 0 || !!K.dead[s], col: dead && u >= 0 ? [1.25, 1.2, 1.15] : [1, 1, 1], open: sat(0.35 + 0.65 * (1 - r0 / (K.D + 0.01))), bulge: main || ribs ? (i, a, r, nn) => { let q = r; if (ribs) return r * (0.90 + 0.13 * Math.abs(Math.cos(a * ribs / 2)) ** 0.8); if (main) { const h = Math.max(0, pts[i]![2]) / K.D; q *= 1 + (fl - 1) * (Math.exp(-h * 2.6) * (1 + 0.45 * Math.cos(a * lob + 1.3 * Math.sin(a * 2 + 1))) + 0.05 * Math.exp(-h * 0.5) * Math.cos(a * 3 + 2)); const az = Math.atan2(nn[1], nn[0]), z = Math.max(0, pts[i]![2]); let toe = 0; for (const t of K.toes) { let e = Math.abs(az - t.a % TAU); e = Math.min(e % TAU, TAU - e % TAU); toe += t.k * (Math.exp(-((e / 0.24) ** 2)) * Math.exp(-h * 3.2) * 1.05 + Math.exp(-((e / 0.42) ** 2)) * Math.exp(-h * 1.1) * 0.22); if (S.planks) toe += S.planks * 1.5 * Math.exp(-((e / 0.075) ** 2)) * sat(1 - h / S.planks) ** 2; } q *= 1 + toe; if (S.folds) { const n = noise(nn[0] * 2.1 + 5, nn[1] * 2.1, z / K.D * 0.22, lob) + 0.5 * noise(nn[0] * 5.2, nn[1] * 5.2 + 3, z / K.D * 0.3, lob + 1); q *= 1 + S.folds * (0.55 * n - 0.55 * Math.exp(-((n / 0.30) ** 2)) * sat(h * 2)) * smooth(1.25, 0.9, z / Math.max(1, K.base)); } if (S.bottle) q *= 1 + S.bottle * Math.sin(Math.PI * sat(vs[i]! / (K.base * 1.1))) ** 0.8 - 0.30 * smooth(0.55, 1.15, z / K.base); } if (main) { const z = pts[i]![2]; q *= flutes(a, z, K.toes, o.seed ?? 0); const own = o.skin?.(a, z, q), b = own ?? bark(a, z, q, OAK.deep, o.seed ?? 0); if (o.fine) q += b.d * smooth(0.03, 0.12, r); o.note?.(M.nv, own ?? { ...b, ...blotches(a, z, b.furrow, OAK.moss, o.seed ?? 0) }); } return q; } : undefined });
  }
  if (level < 3) for (const q of K.roots) { const [p, r] = level ? [q.p, q.r] : finer(q.p, q.r, 2); if (r[0]! < cut) continue; tube(M, p, r, level ? 5 : 16, mat, { reps: Math.max(1, Math.round(TAU * r[0]! / per)), per, open: 0.5 }); } return M;
}
function finer(p: Vector3[], r: number[], k: number): [Vector3[], number[]] { if (p.length < 3) return [p, r]; const q: Vector3[] = [], s: number[] = [], n = p.length; for (let i = 0; i < n - 1; i++) { const a = p[Math.max(0, i - 1)]!, b = p[i]!, c = p[i + 1]!, d = p[Math.min(n - 1, i + 2)]!; for (let j = 0; j < k; j++) { const t = j / k, f = (z: number) => 0.5 * (2 * b[z]! + (c[z]! - a[z]!) * t + (2 * a[z]! - 5 * b[z]! + 4 * c[z]! - d[z]!) * t * t + (3 * b[z]! - a[z]! - 3 * c[z]! + d[z]!) * t * t * t); q.push([f(0), f(1), f(2)]); s.push(mix(r[i]!, r[i + 1]!, t)); } } q.push(p[n - 1]!); s.push(r[n - 1]!); return [q, s]; }
function split(p: Vector3[], r: number[], h: number, top: number): [Vector3[], number[]] { const q: Vector3[] = [], s: number[] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i]!, b = p[i + 1]!, n = a[2] < top ? Math.max(1, Math.ceil(len(sub(b, a)) / h)) : 1; for (let j = 0; j < n; j++) { q.push(mad(a, sub(b, a), j / n)); s.push(mix(r[i]!, r[i + 1]!, j / n)); } } q.push(p[p.length - 1]!); s.push(r[r.length - 1]!); return [q, s]; }
