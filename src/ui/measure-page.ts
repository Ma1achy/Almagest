/** Measures, drawn on the thing itself: its sizes, a distance, an angle, the heights along a line. It comes with the engine. */
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, toDots } from './over';
import { tabRow, type Frame, type Laid } from './paint';
import * as say from './say';
import { BLACK, GREEN, WHITE, fit, measure, type Dots } from './screen';
import { dot, len, type V3 } from './travel';

const LIGHT = 299792458;
export class MeasurePage {
  constructor(private readonly m: Digicam) {}
  draw(d: Dots, e: Engine, f: Frame, laid: Laid) {
    const m = this.m, kind = m.measures[m.measure!.kind];
    const M = m.measure!, [x, y] = toDots(d, e, M.at), p = M.points.map(q => { const s = e.project(q); return s && toDots(d, e, s); });
    if (M.kind) { d.line(x - 8, y, x - 3, y, WHITE); d.line(x + 3, y, x + 8, y, WHITE); d.line(x, y - 8, x, y - 3, WHITE); d.line(x, y + 3, x, y + 8, WHITE); }
    if (m.awake) {
      d.textEnd(fit(e.name(), f.right - 10), f.right, f.top - 40);
      tabRow(d, m.measures, M.kind, false, f.top - 18, 'measure', f, Math.min(250, f.right - 8), laid.zones, (by, to) => m.measureBy(to ?? M.kind + by));
    }
    if (p[0] && p[1]) d.line(...p[0], ...p[1], GREEN);
    if (kind === 'Distance') this.distance(d, e, M.points, p);
    if (kind === 'Profile' && M.points.length === 2) this.profile(d, e, M.points as [V3, V3]);
    if (M.kind === 2 && p[0] && p[1] && p[2]) {
      d.line(...p[1], ...p[2], GREEN);
      // The angle is that of the places in space; the arc is where it stands in the picture.
      const [a, b, c] = M.points as [V3, V3, V3], u = a.map((v, i) => v - b[i]!) as V3, w = c.map((v, i) => v - b[i]!) as V3, n = len(u) * len(w);
      const from = Math.atan2(p[0][1] - p[1][1], p[0][0] - p[1][0]); let turn = Math.atan2(p[2][1] - p[1][1], p[2][0] - p[1][0]) - from; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const R = Math.min(26, .6 * Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), .6 * Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1])), on = (k: number, r = R): [number, number] => [p[1]![0] + r * Math.cos(from + turn * k), p[1]![1] + r * Math.sin(from + turn * k)];
      for (let k = 0; k < 12; k++) d.line(...on(k / 12), ...on((k + 1) / 12), GREEN);
      if (n > 0) { const q = on(.5, Math.abs(turn) < 1 ? -14 : R + 13); d.textMid(say.value(Math.acos(Math.min(1, Math.max(-1, dot(u, w) / n))) * 180 / Math.PI) + '°', q[0], q[1] - 3, GREEN); }
    }
    for (const [i, s] of p.entries()) if (s && !this.held(d, e, M.points[i]!)) { d.rect(s[0] - 2, s[1] - 2, 5, 5, BLACK); d.frame(s[0] - 2, s[1] - 2, 5, 5, GREEN); }
    if (kind === 'Sizes') this.sizes(d, e, f);
    // In a low window the bottom line comes this far to the left.
    scaleBar(d, e, 10, d.h - (!f.narrow && d.h < 330 ? 48 : 24));
  }
  /** The ball a point lies on, where it is too small to show its points: it has the brackets of what is meant. */
  private held(d: Dots, e: Engine, p: V3) { const b = e.ballAt(p); return b && e.size(b.id) * d.h < 14 ? b : null; }
  /** How far, and under it how long light takes there; near by, how far the line is from here. */
  private distance(d: Dots, e: Engine, at: V3[], p: ([number, number] | null)[]) {
    p.forEach((s, i) => { const b = s && this.held(d, e, at[i]!), q = b && e.project(b.at); if (!b || !q) return; const [x, y] = toDots(d, e, q), h = Math.max(8, e.size(b.id) * d.h + 4); brackets(d, x, y, h, h, 4); const o = p[1 - i], left = o ? o[0] > s[0] : false; if (left) d.textEnd(b.name, x - h - 5, y - 3); else d.text(b.name, x + h + 5, y - 3); });
    const [a, b] = p; if (!a || !b) return;
    const far = e.span(at[0]!, at[1]!), steep = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]), x = Math.round((a[0] + b[0]) / 2) + 6, y = Math.round((a[1] + b[1]) / 2) + (steep ? -9 : (b[0] - a[0]) * (b[1] - a[1]) > 0 ? -25 : 6);
    d.text(say.length(far), x, y, GREEN); if (!e.system) return;
    const from = e.farFrom(at[0]!.map((v, i) => (v + at[1]![i]!) / 2) as V3); d.text(far > 1e9 ? 'Light ' + say.duration(far / LIGHT) : say.length(from) + ' away', x, y + 12);
  }
  /** Heights along the line, lower left over the length bar: the highest over the lowest, and how far it goes. */
  private profile(d: Dots, e: Engine, at: [V3, V3]) {
    const w = Math.min(120, d.w - 90), h = 44, x = 10, y = d.h - 36, list = e.heights(at[0], at[1], w); if (!list.length) return;
    const low = Math.min(...list), high = Math.max(...list), all = Math.max(high - low, 1e-6);
    d.rect(x, y - h - 2, 1, h + 3, WHITE); d.rect(x, y, w, 1, WHITE); list.forEach((v, i) => { const n = 1 + Math.round((v - low) / all * (h - 2)); d.rect(x + i, y - n, 1, n, WHITE); });
    d.text(say.length(high - low), x + w + 5, y - h); d.text(say.length(e.span(at[0], at[1])), x + w + 5, y - 4);
  }
  /** Lines beside the thing, each as long as what it stands for, and how fast a galaxy turns. */
  private sizes(d: Dots, e: Engine, f: Frame) {
    const at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
    for (const [k, x] of e.extents().entries()) {
      const a = at(x.ends[0]), b = at(x.ends[1]); if (!a || !b) continue;
      let dx = b[0] - a[0], dy = b[1] - a[1]; const n = Math.hypot(dx, dy); if (n < 12) continue; dx /= n; dy /= n;
      // Off to the side: away from the list, for the whole; close by, for a part.
      let nx = -dy, ny = dx; if (nx > .3 || Math.abs(nx) <= .3 && ny < 0) { nx = -nx; ny = -ny; }
      const off = k ? 9 : e.system ? n / 2 + 10 : Math.max(16, n * .5 * .5 + 12), A: [number, number] = [a[0] + nx * off, a[1] + ny * off], B: [number, number] = [b[0] + nx * off, b[1] + ny * off];
      d.line(...A, ...B, WHITE); for (const q of [A, B]) if (k) d.line(...q, q[0] - nx * 5, q[1] - ny * 5, WHITE); else d.line(q[0] - nx * 3, q[1] - ny * 3, q[0] + nx * 3, q[1] + ny * 3, WHITE);
      const words = [x.name, say.length(x.metres)].filter(Boolean), wide = Math.max(...words.map(t => measure(t))), side = Math.abs(nx) > .5, mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      const X = side ? mx - 7 - wide : mx - wide / 2, Y = side ? my - 6 * words.length : ny > 0 ? my + 7 : my - 6 - 12 * words.length;
      words.forEach((t, i) => d.textEnd(t, Math.min(f.W - 4, Math.max(4 + wide, Math.round(X + wide))), Math.min(d.h - 40, Math.max(4, Math.round(Y + 12 * i)))));
    }
    const t = e.turning(); if (!t) return;
    const w = t.way.map(at); for (let i = 1; i < w.length; i++) if (w[i - 1] && w[i]) d.line(...w[i - 1]!, ...w[i]!, WHITE);
    // The way it turns.
    const a = w[10], b = w[12]; if (a && b) { const n = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const k of [-2.6, 2.6]) d.line(...b, Math.round(b[0] + 5 * Math.cos(n + k)), Math.round(b[1] + 5 * Math.sin(n + k)), WHITE); }
    const s = w[6], words = say.grouped(Math.round(t.kms)) + ' km/s'; if (s) d.text(words, Math.min(f.right - measure(words), s[0] + 8), s[1] - 3);
  }
}

const NICE = [1, 2, 5];
/** A round length no longer than `most` dots at the distance looked at. */
function scaleBar(d: Dots, e: Engine, x: number, y: number) {
  const each = e.perPixel() * e.session.camera.height / d.h;
  if (!(each > 0) || !Number.isFinite(each)) return;
  const LY = 9.4607304725808e15, u = each * 80 > .5 * LY ? LY : each * 80 > 3e10 ? 149597870700 : each * 80 > 1000 ? 1000 : 1, most = each * 80 / u, ten = 10 ** Math.floor(Math.log10(most)), n = [...NICE].reverse().find(k => k * ten <= most)! * ten, w = Math.round(n * u / each);
  d.rect(x, y + 4, w, 1, WHITE); d.rect(x, y, 1, 5, WHITE); d.rect(x + w, y, 1, 5, WHITE);
  d.text(say.length(n * u), x + w + 6, y - 1);
}
