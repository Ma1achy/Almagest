/** Frozen water under electrons (sea.py, in_ice, of cloud/inner-zoom): a small curved bacterium, its two skins, its ribosomes, its thread; viruses beside it. Loss of electrons by path, blurred by the few that may be spent. nm. */
import { cells, fbm, soft, vhash } from '../noise';
import { blur, clip, counts, mean, percentiles, std } from '../numpy';
import type { Picture, Window } from '../view/scope';

const { sin, cos, sqrt, exp, abs, hypot, max, min, PI } = Math;
const VIRUS: readonly (readonly [number, number, number])[] = [[395, 60, 1], [430, -260, 2.1], [-470, 300, 4], [330, 330, 0.8], [-420, -330, 5.2], [150, 318, 2.9]];
export function inIce({ field, w, h, cx, cy }: Window, seed = 7): Picture {
  const px = field / w, f = new Float64Array(w * h), c = cos(0.5), s = sin(0.5), L = 330, R = 118, bell = (x: number) => exp(-x * x);
  for (let j = 0, i = 0; j < h; j++) for (let q = 0; q < w; q++, i++) {
    const x = (q + 0.5 - w / 2) * px + cx, y = (h / 2 - j - 0.5) * px + cy, X = (x + 40) * c + (y + 30) * s, Y = (y + 30) * c - (x + 40) * s - 60 * (X / 400) ** 2 + 20, d = hypot(max(abs(X) - L, 0), Y), out = soft(R + px, R - px, d);
    let v = 0.10 * fbm(x / 300, y / 300, 441, 3) + out * (0.18 + 0.30 * sqrt(max(R * R - d * d, 0)) / R);
    for (const [r, a] of [[R, 0.75], [R - 5, 0.55], [R - 26, 0.75], [R - 31, 0.55]] as const) v += a * bell((d - r) / hypot(2.2, px * 0.6)) * min(1, 2.2 / (px * 0.6));
    v -= 0.10 * soft(R - 30, R - 27, d) * out;
    if (d < R - 38) {
      const k = cells(X / 23, Y / 23, 443, 0.95), e = hypot(X / 210, Y / 46);
      if (vhash(k.I, k.J, 445) < 0.62 && e + 0.3 * fbm(X / 60, Y / 40, 447, 2) > 0.85) v += 0.62 * exp(-((k.d1 * 23 / 9.5) ** 4)) * (vhash(k.I, k.J, 446) * 0.5 + 0.5);
      v += 0.22 * abs(fbm(X / 9, Y / 9, 448, 3, px / 9)); if (e < 0.8) v += 0.18 * abs(sin(X / 7 + 3 * fbm(X / 50, Y / 50, 449, 2)));
    }
    // Store of carbon, pale.
    for (const [gx, gy, r] of [[180, 10, 30], [-215, 25, 26]] as const) v += -0.25 * soft(r, r - 3, hypot(X - gx, Y - gy)) * 1.4;
    for (const [vx, vy, a] of VIRUS) {
      if (abs(x - vx) > 60 || abs(y - vy) > 60) continue;
      const u = (x - vx) * cos(a) + (y - vy) * sin(a), t = (y - vy) * cos(a) - (x - vx) * sin(a), hexa = max(abs(t) * 0.866 + abs(u) * 0.5, abs(u));
      v += 0.52 * soft(28, 26, hexa) + 0.35 * bell((hexa - 27) / 2.5) + (px < 1.2 ? 0.10 * soft(24, 22, hexa) * sin(hypot(u, t) / 25 * 2 * PI * 10 / 2) : 0);
      if (u < -25 && u > -40) v += 0.50 * soft(5.5, 4, abs(t));
    }
    f[i] = v;
  }
  const img = blur(counts(blur(f, w, h, 1.2 / px).map(v => exp(-0.55 * v)), 16 * min(px * px, 6), seed), w, h, max(0.8, 1.1 / px)), m = percentiles(img, [50])[0]!, sd = std(img, mean(img)), a = new Float64Array(3 * w * h);
  img.forEach((v, i) => { a[3 * i] = a[3 * i + 1] = a[3 * i + 2] = clip(0.62 + (v - m) / sd * 0.17, 0, 1); });
  return { w, h, a };
}
