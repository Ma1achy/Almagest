// Draws galaxies into a linear picture from their records alone, with sprite.ts as the light profile.
// Reference painter for the catalogue's own pictures: slow, on one core. Not part of the renderer.
import { EXPONENTIAL, sprite, VAUCOULEURS } from '../../../src/photometric/census/sprite';
import type { GalaxyRecord, Vec3 } from '../../../src/universe/interface';
import { hydrogen, lightAt } from '../../../src/universe/light';

const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (v: Vec3) => { const l = Math.hypot(...v) || 1; return v.map(x => x / l) as Vec3; };
export interface Camera { right: Vec3; up: Vec3; look: Vec3; /** Pixels a radian at the middle. */ scale: number; w: number; h: number }
export function cameraOf(look: Vec3, up: Vec3, fov: number, w: number, h: number): Camera { const l = unit(look), r = unit(cross(l, up)); return { look: l, right: r, up: cross(r, l), scale: w / 2 / Math.tan(fov / 2 * Math.PI / 180), w, h }; }

// eye: Wyman, Sloan & Shirley 2013 single-lobe fits of the CIE 1931 curves (from memory), then linear sRGB
const lobe = (x: number, m: number, a: number, b: number) => Math.exp(-0.5 * ((x - m) / (x < m ? a : b)) ** 2);
const WAVES = Array.from({ length: 16 }, (_, i) => 0.4 + 0.02 * i), EYE = WAVES.map(u => { const n = u * 1000, X = 1.056 * lobe(n, 599.8, 37.9, 31) + 0.362 * lobe(n, 442, 16, 26.7) - 0.065 * lobe(n, 501.1, 20.4, 26.2), Y = 0.821 * lobe(n, 568.8, 46.9, 40.5) + 0.286 * lobe(n, 530.9, 16.3, 31.1), Z = 1.217 * lobe(n, 437, 11.8, 36) + 0.681 * lobe(n, 459, 26, 13.8); return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z]; });
// white: equal light at a G2 star's colours, close to 5800 K
const planck = (u: number) => u ** -5 / (Math.exp(14388 / (u * 5800)) - 1), WHITE = [0, 1, 2].map(c => WAVES.reduce((s, u, i) => s + EYE[i]![c]! * planck(u), 0) / WAVES.reduce((s, u) => s + planck(u), 0));
/** Linear colour of light in the eight bands, its waves stretched by 1 / q on the way; hydrogen takes its share from z. */
export function colourOf(light: ArrayLike<number>, q: number, z = 0): Vec3 {
  const out: Vec3 = [0, 0, 0];
  // bands hold light per unit of frequency; the eye wants it per unit of wavelength
  WAVES.forEach((u, i) => { const f = lightAt(light, 0, u * q) * (0.6166 / u) ** 2 * hydrogen(u, z, q * (1 + z) - 1); for (let c = 0; c < 3; c++) out[c]! += f * EYE[i]![c]! / WHITE[c]! / WAVES.length; });
  return out;
}

/** Adds one galaxy: `d` from the camera, comoving Mpc; q: its scale factor over the camera's, at most 1. Light in r-band Suns per
 *  steradian per proper Mpc^2 of the camera. `blur`: sigma of the lens, pixels. `streak`: its motion in this frame, pixels. */
export function draw(img: Float32Array, cam: Camera, r: GalaxyRecord, d: Vec3, q: number, aCam: number, blur: number, streak?: [number, number], gain = 1) {
  const D = Math.hypot(...d), way = d.map(v => v / D) as Vec3, f = dot(way, cam.look);
  if (f < 0.05) return;
  const cx = cam.w / 2 + cam.scale * dot(way, cam.right) / f, cy = cam.h / 2 - cam.scale * dot(way, cam.up) / f;
  const tilt = Math.abs(dot(r.axis, way)), s = sprite(r.galaxy, tilt), a = r.galaxy.z ? 1 / (1 + r.galaxy.z) : 1, px = cam.scale / f / (D * a * 1000);
  // the long axis lies across the axis of spin as seen on the sky
  const sx = dot(r.axis, cam.right), sy = -dot(r.axis, cam.up), l = Math.hypot(sx, sy) || 1, ex = -sy / l, ey = sx / l;
  // surface brightness falls as q^4 (q^3 and the band's own stretch, here one factor for the whole band)
  const flux = gain * cam.scale ** 2 / (4 * Math.PI * (D * aCam) ** 2) * q * q * q * q * (aCam / a) ** 2 / (cam.scale ** 2);
  for (const p of s.parts) {
    const c = colourOf(p.light, q, r.galaxy.z);
    for (const [share, width] of p.round ? VAUCOULEURS : EXPONENTIAL) {
      // two directions of spread, plus lens and streak
      const A = (width * p.half * px) ** 2, B = A * p.axis ** 2, vx = streak ? streak[0] ** 2 / 12 : 0, vy = streak ? streak[1] ** 2 / 12 : 0, vxy = streak ? streak[0] * streak[1] / 12 : 0;
      const xx = A * ex * ex + B * ey * ey + blur * blur + vx, yy = A * ey * ey + B * ex * ex + blur * blur + vy, xy = (A - B) * ex * ey + vxy, det = xx * yy - xy * xy, amp = flux * share / (2 * Math.PI * Math.sqrt(det));
      const rx = 5.5 * Math.sqrt(xx), ry = 5.5 * Math.sqrt(yy), x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(cam.w - 1, Math.ceil(cx + rx)), y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(cam.h - 1, Math.ceil(cy + ry));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = x - cx, v = y - cy, e = (yy * u * u - 2 * xy * u * v + xx * v * v) / det; if (e > 30) continue; const g = amp * Math.exp(-0.5 * e), o = 3 * (y * cam.w + x); img[o]! += g * c[0]; img[o + 1]! += g * c[1]; img[o + 2]! += g * c[2]; }
    }
  }
}
/** Where a direction falls on the picture, or null behind the camera. */
export function onto(cam: Camera, d: Vec3): [number, number] | null { const D = Math.hypot(...d), f = dot(d, cam.look) / D; return f < 0.05 ? null : [cam.w / 2 + cam.scale * dot(d, cam.right) / D / f, cam.h / 2 - cam.scale * dot(d, cam.up) / D / f]; }
