// Two flights, drawn from the catalogue alone. Raw rgb24 frames go to standard output, for ffmpeg.
//   node film.mjs group SCENE.json FROM TO FRAMES W H         from one large galaxy of a group to its neighbour
//   node film.mjs out   SCENE.json FROM TO FRAMES W H         from beside a home galaxy to first light, clock stopped at home
// Add a file name at the end: the tiles of the flight are read from it, or written to it when it is not there yet.
// No frame may flash: a galaxy that moves is drawn as its streak; one that would cross the picture in a few frames gives
// its light to the even mean instead. Each frame's mean brightness goes to standard error for the test.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { addressRow, mpcOf, openCatalogue, placeOf } from '../../../src/universe/catalogue';
import { ageAt, ETA_NOW, zAtChi } from '../../../src/universe/time/cosmology';
import { ENTRY_BYTES, KNOTS, type Clock, type Vec3 } from '../../../src/universe/interface';
import { cameraOf, colourOf, draw, onto } from './paint';
import type { Scene } from './scenes';

const [mode, file] = process.argv.slice(2, 4) as [string, string], [from, to, frames, W, H] = process.argv.slice(4, 9).map(Number) as [number, number, number, number, number];
const sc = JSON.parse(readFileSync(file, 'utf8')) as Scene, s = openCatalogue({ hostRoom: 400e6, fieldRoom: 120e6 });
const kept = process.argv[9];
if (kept && existsSync(kept)) { const b = readFileSync(kept); s.load(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
const add = (a: Vec3, b: Vec3, k = 1) => a.map((x, i) => x + k * b[i]!) as Vec3, sub = (a: Vec3, b: Vec3) => add(a, b, -1), len = (v: Vec3) => Math.hypot(...v), unit = (v: Vec3) => v.map(x => x / len(v)) as Vec3;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], smooth = (a: number, b: number, x: number) => { const f = Math.max(0, Math.min(1, (x - a) / (b - a))); return f * f * (3 - 2 * f); };
const A = s.recordNow(sc.at!, ETA_NOW), home = mpcOf(A.place), clock: Clock = { etaNow: ETA_NOW, s: 1, origin: A.place };

/** Glare: three widening box blurs of a quarter-size picture; then the film curve of develop.py. */
function develop(img: Float32Array, light: number): Uint8Array {
  const w = W >> 2, h = H >> 2, small = new Float32Array(3 * w * h);
  for (let y = 0; y < h * 4; y++) for (let x = 0; x < w * 4; x++) for (let c = 0; c < 3; c++) small[3 * ((y >> 2) * w + (x >> 2)) + c]! += img[3 * (y * W + x) + c]! / 16;
  const halo = new Float32Array(small.length);
  let last = small;
  for (const [r, share] of [[1, 0.03], [4, 0.02], [14, 0.01]] as const) { last = box(box(last, w, h, r), w, h, r); for (let i = 0; i < halo.length; i++) halo[i]! += share * last[i]!; }
  const out = new Uint8Array(3 * W * H), k = 0.2 / light;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = Math.max(0, Math.min(w - 1.001, (x - 1.5) / 4)), v = Math.max(0, Math.min(h - 1.001, (y - 1.5) / 4)), i = u | 0, j = v | 0, p = 3 * (j * w + i), fu = u - i, fv = v - j, o = 3 * (y * W + x), q = [0, 0, 0];
    for (let c = 0; c < 3; c++) q[c] = Math.max(0, k * (0.94 * img[o + c]! + (halo[p + c]! * (1 - fu) + halo[p + 3 + c]! * fu) * (1 - fv) + (halo[p + 3 * w + c]! * (1 - fu) + halo[p + 3 * w + 3 + c]! * fu) * fv));
    const top = Math.max(...q, 1e-12), b = 1 - Math.exp(-top), white = Math.max(0, Math.min(1, (top - 1) / 6)) ** 0.7;
    for (let c = 0; c < 3; c++) { const l = b * (q[c]! / top * (1 - white) + white), e = l < 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055; out[o + c] = Math.max(0, Math.min(255, Math.floor(e * 255 + ((x * 0.754877 + y * 0.569840 + c * 0.33) % 1)))); }
  }
  return out;
}
function box(a: Float32Array, w: number, h: number, r: number) {
  const run = (src: Float32Array, n: number, m: number, step: number, jump: number) => { const out = new Float32Array(src.length); for (let l = 0; l < m; l++) for (let c = 0; c < 3; c++) { let sum = 0; const at = (i: number) => src[l * jump + Math.max(0, Math.min(n - 1, i)) * step + c]!; for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < n; i++) { out[l * jump + i * step + c] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } } return out; };
  return run(run(a, w, h, 3, 3 * w), h, w, 3 * w, 3);
}

interface Pose { p: Vec3; look: Vec3 }
let pose: (t: number) => Pose, up: Vec3, fov = 60, cut = 14;
if (mode === 'group') {
  const all = s.around(placeOf(home), 1.1, clock, 1e11), B = Array.from({ length: all.count }, (_, i) => s.recordNow(addressRow(all, i), all.eta[i]!)).filter(r => len(sub(mpcOf(r.place), home)) > 0.6).sort((a, b) => b.galaxy.stars - a.galaxy.stars)[0]!;
  const goal = mpcOf(B.place), way = sub(goal, home), L = len(way), w = unit(way), side = unit(cross(w, Math.abs(w[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0])); up = cross(side, w);
  // slow near both, quick between; passing the first at some 40 kpc
  pose = t => { const g = 0.5 * (1 + Math.tanh(2.1 * (2 * t - 1)) / Math.tanh(2.1)), at = -0.13 + g * (L + 0.13 - 0.075); return { p: add(add(add(home, w, at), side, 0.045 * (1 - g)), up, 0.02 + 0.015 * g), look: unit(sub(add(goal, side, 0.012 * (1 - g) * L), add(add(add(home, w, at), side, 0.045 * (1 - g)), up, 0.02))) }; };
} else {
  const w = unit([0.48, 0.62, 0.62]), side = unit(cross(w, [0, 0, 1])); up = cross(side, w); fov = 65; cut = 13;
  // distance grows by one factor in equal times to 9500 Mpc; from there the gap to the wall at 13,880 Mpc closes the same way, with
  // no change of speed between; the start is beside the disc, looking past it
  pose = t => { const r = along(t); return { p: add(add(home, w, r - 0.17), side, 0.035), look: w }; };
}
function along(t: number) { const grow = 12.1548, close = 4.28, turn = grow / (grow + close * 4380 / 9500); return t < turn ? 0.05 * Math.exp(grow * t / turn) : 13880 - 4380 * Math.exp(-9500 / 4380 * grow * (t - turn) / turn); }
/** Light of all galaxies per comoving Mpc^3 at each knot, as colour seen on the spot. */
const J: Vec3[] = [];
const glow = (z: number): Vec3 => { const k = KNOTS.findIndex(v => v > z), one = (i: number): Vec3 => { const three = [i - 1, i, i + 1].map(q => raw(Math.max(0, Math.min(KNOTS.length - 1, q)))); return [0, 1, 2].map(c => (three[0]![c]! + 2 * three[1]![c]! + three[2]![c]!) / 4) as Vec3; }, raw = (i: number) => J[i] ??= (() => { const { light, weight } = s.sampleAt(i), sum = new Float32Array(8); for (let q = 0; q < weight.length; q++) for (let b = 0; b < 8; b++) sum[b]! += weight[q]! * light[8 * q + b]!; return colourOf(sum, 1); })(); if (k < 0) return [0, 0, 0]; if (!k) return one(0); const f = (z - KNOTS[k - 1]!) / (KNOTS[k]! - KNOTS[k - 1]!); return one(k - 1).map((v, c) => v * (1 - f) + one(k)[c]! * f) as Vec3; };
const planck = (T: number): Vec3 => { const band = [0.1539, 0.2316, 0.355, 0.4686, 0.6166, 0.748, 0.893, 1.99].map(u => u ** -3 / Math.expm1(Math.min(600, 14388 / (u * T)))); return colourOf(band.map(v => v * 1e60), 1).map(v => Math.max(0, v)) as Vec3; };

for (let n = from; n < to; n++) {
  const t = n / (frames - 1), { p, look } = pose(t), next = pose(t + 1 / (frames - 1)), cam = cameraOf(look, up, fov, W, H), cam2 = cameraOf(next.look, up, fov, W, H), d0 = len(sub(p, home)), z = mode === 'out' ? Math.max(0, zAtChi(d0)) : 0, aCam = 1 / (1 + z), step = len(sub(next.p, p)), img = new Float32Array(3 * W * H);
  // tiles cannot follow at top speed, and nothing single can be seen then: the list ends as galaxies turn into mean light
  const single = 1 - smooth(2, 5, step);
  let listed = 0;
  if (single > 0 && z < 12) {
    const corner = Math.atan(Math.hypot(W, H) / 2 / cam.scale), e = s.look({ ...clock, apex: placeOf(p), axis: look, cosHalf: Math.cos(corner + 0.02), chi: [0, 1e4], cut: { magnitude: cut } }), v = new DataView(e.gpu);
    for (let i = 0; i < e.count; i++) {
      const d = p.map((x, a) => v.getInt32(i * ENTRY_BYTES + 4 * a, true) - x + e.offset[3 * i + a]!) as Vec3, a = onto(cam, d), b = onto(cam2, sub(d, sub(next.p, p)));

            const r = s.recordNow(addressRow(e, i), e.eta[i]!), size = 2 * r.galaxy.radius / 1000 / (1 + r.galaxy.z) / len(d) * (1 + z) * cam.scale;
      // what moves by less than its own size needs no streak to be seen, and may not vanish as it goes by
      const m: [number, number] = a && b && size < 60 ? [b[0] - a[0], b[1] - a[1]] : [0, 0], fade = single * (1 - smooth(1, 3.5, Math.hypot(...m) / (W / 25 + size))) * smooth(0, 1, 2.5 * (cut - e.rank[i]!));
      if (fade <= 0.002) continue;
      listed++;
      draw(img, cam, r, d, Math.min(1, 1 / (1 + r.galaxy.z) / aCam), aCam, 0.75, m, fade);
    }
  }
  // mean light along the line of sight, from the camera out: the faint, and all once they race
  const mean: Vec3 = [0, 0, 0], tiny = 1 / (4 * Math.PI) / cam.scale ** 2 * cam.scale ** 2;
  for (let q = 0, dr = 60; q < 200; q++) { const r = (q + 0.5) * dr, zz = zAtChi(d0 + r); if (zz > 18) break; const a = 1 / (1 + zz), ratio = Math.min(1, a / aCam), g = glow(zz), k = (1 - smooth(7, 18, zz)) ** 2 * tiny * dr * ratio ** 4 / a ** 2 / cam.scale ** 2; for (let c = 0; c < 3; c++) mean[c]! += k * g[c]! * ratio ** (1.2 * (2 - c) / 2) * (1 - 0.35 * single); }
  // first light: black body at 2.7255 (1 + z), the exposure closing as it brightens like an eye that adapts
  const T = 2.7255 * (1 + z), body = planck(T), bright = Math.max(...body), seen = bright > 0 ? smooth(560, 1500, T) ** 2 * 5 : 0, light = (mode === 'group' ? 2.5e5 : 4e5) * (1600 / W) ** 2;
  for (let o = 0; o < img.length; o += 3) for (let c = 0; c < 3; c++) img[o + c]! += mean[c]! + (seen ? seen * light * body[c]! / bright : 0);
  const out = develop(img, light);
  let sum = 0;
  for (let i = 0; i < out.length; i += 3 * 37) sum += out[i]! + out[i + 1]! + out[i + 2]!;
  process.stderr.write(`${n} mean ${(sum / (out.length / 37)).toFixed(3)} listed ${listed} distance ${d0.toPrecision(4)} z ${z.toPrecision(3)} age ${ageAt(z).toPrecision(3)} step ${step.toPrecision(3)} tiles ${s.web.made}\n`);
  await new Promise<void>(r => process.stdout.write(out, () => r()));
}
if (kept && !existsSync(kept)) writeFileSync(kept, new Uint8Array(s.save()));
