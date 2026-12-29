/**
 * Seats of strokes on any surface: as many as a coat needs at each distance, chosen by size on the screen, the coarse ones among the fine ones. So nothing jumps as
 * the eye comes nearer, and a stroke stays on the stone it was put on. Only the surface and the eye decide; whether it is hidden is asked of the picture later.
 */
import { seats } from './ground';
type P3 = readonly [number, number, number];
export interface SeatView { w: number; h: number; focal: number; eye: P3; /** x, y on the page, depth, distance. */ see(p: P3): readonly [number, number, number, number] }
export interface SeatSkin { roots: { u: number; v: number; size: number; id: number }[]; place(u: number, v: number): P3; normal(p: P3): P3; scale: number; nearest?: number }
export interface Seated { at: P3; normal: P3; id: number; x: number; y: number; far: number; grown: number }
/** `perPixel`: strokes a pixel of the page, at most `most` times as many where much happens (`busy` at a page point). */
export function seated(view: SeatView, skin: SeatSkin, coat: number, perPixel: number, give: (s: Seated) => void, busy: (x: number, y: number) => number = () => 1, most = 1.6) {
  const lg = (x: number) => Math.log(Math.max(x, 1e-30)) / Math.log(4), R = 40, a = view.w / 2 + R, b = view.h / 2 + R, f = view.focal;
  for (const r of skin.roots) { const dens = (z: number, cos: number, k: number) => lg(perPixel * k * (f / z * skin.scale) ** 2 * cos * r.size * r.size);
    seats({ ...r, id: r.id * 8 + 3 + coat }, (u, v, s) => { const p = skin.place(u + s / 2, v + s / 2), rad = s * skin.scale * .8, [x, y, z, far] = view.see(p), q = z / f; if (z < -rad || (Math.abs(x - view.w / 2) * Math.abs(q) * f - z * a) / Math.hypot(f, a) > rad || (Math.abs(y - view.h / 2) * Math.abs(q) * f - z * b) / Math.hypot(f, b) > rad) return -1; return dens(Math.max(far - rad, skin.nearest ?? .02 * far), 1, most); }, s => {
      const p = skin.place(s.u, s.v), [x, y, z, far] = view.see(p); if (z <= 0 || x < -20 || y < -20 || x >= view.w + 20 || y >= view.h + 20) return; const n = skin.normal(p), cos = (n[0] * (view.eye[0] - p[0]) + n[1] * (view.eye[1] - p[1]) + n[2] * (view.eye[2] - p[2])) / far; if (cos <= .03) return;
      const t = Math.min(1, (cos - .03) / .23), g = Math.min(1, (dens(z, Math.max(.12, cos), busy(x, y)) - s.born) / .35) * t * t * (3 - 2 * t); if (g > 0) give({ at: p, normal: n, id: s.id, x, y, far, grown: g }); }); } }
