import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, dotted, toDots } from './over';
import type { Frame, Laid } from './paint';
import * as say from './say';
import { DIM, FAINT, GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';
import type { V3 } from './travel';
import { KIND_COLOR, drawKindIcon, drawLegend } from './map-key';
import { drawOrbits } from './map-lines';

import { entries, samePick } from './map-input';
export { KIND_COLOR, KIND_FADE, KIND_ICON, KIND_LABEL, MAP_KINDS } from './map-key';

type Way = readonly ([number, number] | null)[];
export function fitsMap(way: Way, wide: number) {
  let long = 0;
  for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; if (!a || !b) return false; long += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return long < 12 * wide;
}

interface LabelItem { text: string; x: number; y: number; c: number; close: boolean; weight: number }

function names(d: Dots, said: readonly LabelItem[], taken: Box[]) {
  const ordered = [...said].sort((a, b) => b.weight - a.weight);
  for (const { text, x, y, c, close } of ordered) {
    if (!text) continue;
    const w = measure(text), X = Math.round(x), Y = Math.round(y);
    let best: Box | null = null, least = Infinity;
    const candidates = close
      ? [[X + 4, Y - 4], [X - 4 - w, Y - 4]] as const
      : [[X + 8, Y - 4], [X - 8 - w, Y - 4], [X + 8, Y + 6], [X + 8, Y - 15], [X - 8 - w, Y + 6], [X - 8 - w, Y - 15], [X + 16, Y - 4], [X - 16 - w, Y - 4], [X + 16, Y + 10], [X + 16, Y - 19], [X - 16 - w, Y + 10], [X - 16 - w, Y - 19]] as const;
    for (const [i, j] of candidates) {
      const b = { x: i, y: j, w, h: 10 };
      if (i < 4 || j < 2 || i + w > d.w - 4 || j > d.h - 12 || taken.some(t => t.x < i + w + 4 && i < t.x + t.w + 4 && t.y < j + 11 && j < t.y + t.h + 1)) continue;
      let under = 0; for (let v = j - 1; v < j + 10; v++) for (let u = i - 2; u < i + w + 2; u++) if (u >= 0 && u < d.w && v >= 0 && v < d.h && d.data[v * d.w + u]) under++;
      if (under < least) { least = under; best = b; }
    }
    if (best) { taken.push(best); d.text(text, best.x, best.y, c); }
  }
}

/** Where a line of the globe goes behind its edge, the end farthest to the right: its name stands beside the globe and not on it. */
export function rim(points: readonly V3[], sees: (p: V3) => boolean, at: (p: V3) => [number, number] | null): [number, number] | null {
  const ends = points.filter((p, i) => sees(p) && (i > 0 && !sees(points[i - 1]!) || i < points.length - 1 && !sees(points[i + 1]!))), all = (ends.length ? ends : points.filter(sees)).map(at).filter(s => s !== null);
  return all.length ? all.reduce((a, b) => b[0] > a[0] ? b : a) : null;
}

export function chart(d: Dots, m: Digicam, e: Engine, f: Frame, laid?: Laid) {
  const at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
  const c = e.drawnCamera();
  const said: LabelItem[] = [];
  const taken: Box[] = [{ x: f.cx - 70, y: f.cy - 58, w: f.W, h: f.H }, { x: 0, y: (f.narrow ? f.cy - 74 : f.H - 31) - 6, w: f.W, h: 19 }];
  const name = (text: string, x: number, y: number, col = WHITE, weight = 50, close = false) => { said.push({ text, x, y, c: col, close, weight }); };

  const you = e.you(), mark = you && at(you);
  if (you && e.came.length > 1) dotted(d, [...e.came.map(p => { const q = e.whereWas(p); return q && at(q); }), mark], WHITE, 3);
  const ahead = e.ahead;
  if (ahead) {
    dotted(d, ahead.line.map(at), GREEN, 2);
    const end = at(ahead.line[ahead.line.length - 1]!);
    if (end) { d.ring(end[0], end[1], 4, GREEN); d.dot(end[0], end[1], GREEN); }
  }
  if (mark && !e.hides(you)) {
    d.ring(mark[0], mark[1], 6, WHITE);
    drawKindIcon(d, 'ship', mark[0], mark[1], WHITE);
    name('You', mark[0], mark[1], WHITE, 95);
  }

  const sm = e.systemMap();
  if (!sm || e.mapStep >= 2) {
    for (const [label, r] of e.rings()) {
      const way = Array.from({ length: 97 }, (_, i) => at(r(i / 96 * 2 * Math.PI)));
      if (fitsMap(way, d.w)) {
        dotted(d, way, FAINT);
        const s = at(r(.6));
        if (s) name(label, s[0], s[1], GREY, 35, true);
      }
    }
  }

  if (e.system) {
    if (sm) drawOrbits(d, e, sm.orbits);
    const g = e.globe();
    if (g.lines.length) {
      for (const line of g.lines) {
        let last: [number, number] | null = null;
        for (const p of line.points) {
          const s = g.sees(p) ? at(p) : null;
          if (s && last) d.line(last[0], last[1], s[0], s[1], line.main ? GREY : FAINT, line.main ? 0 : 2);
          last = s;
        }
        if (line.name) {
          const anchor = line.kind === 'lon'
            ? (g.sees(line.points[18]!) ? at(line.points[18]!) : g.sees(line.points[16]!) ? at(line.points[16]!) : rim(line.points, g.sees, at))
            : rim(line.points, g.sees, at);
          const weight = line.main ? 25 : line.name.startsWith('90°') ? 18 : 15;
          if (anchor) name(line.name, anchor[0], anchor[1], line.main ? GREY : DIM, weight, line.kind === 'lon');
        }
      }
    }
  }

  for (const { at: point, pick, radius, weight } of entries(e, m.mapPick)) {
    const [x, y] = toDots(d, e, point), size = radius * d.spanH / c.height, on = samePick(m.mapPick, pick);
    const kind = pick.mapKind, col = on ? GREEN : kind ? KIND_COLOR[kind] : WHITE;
    if (pick.star) {
      if (!on && !pick.name) { d.dot(x, y, DIM); continue; }
      const foot = at(pick.star.foot);
      if (foot) {
        dotted(d, [foot, [x, y]], FAINT, 3);
        d.rect(Math.round(foot[0]) - 1, Math.round(foot[1]), 3, 1, GREY);
      }
    }
    if (pick.galaxy) {
      if (pick.galaxy.key === 'home') d.ring(x, y, 4, col);
      else { d.ring(x, y, Math.max(3, Math.min(9, size)), on ? GREEN : GREY); d.dot(x, y, col); }
    } else if (kind && size < 10) drawKindIcon(d, kind, x, y);
    if (on) {
      const b = Math.min(d.h * .4, Math.max(9, size + 4));
      brackets(d, x, y, b, b * .85, Math.min(6, b * .5));
      if (b < 40) taken.push({ x: x - b, y: y - b * .85, w: 2 * b, h: 1.7 * b });
    }
    if (size < 50 || on || pick.galaxy) name(on ? m.mapPick!.name : pick.name, x, y, col, on ? 100 : weight);
  }

  for (const p of m.pictures.slice(0, 12)) {
    const q = e.whereWas(p), s = q && !e.hides(q) && at(q);
    if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, s[0], s[1], GREY, 45); }
  }
  if (m.mapPick?.at && !m.mapPick.mapKind) {
    const s = at(m.mapPick.at);
    if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); }
  }

  const legend = drawLegend(d, m, f, taken, laid);
  const prompt = m.journey!.draw(d, e, f, laid);
  if (prompt) taken.push({ x: f.edge - 174, y: f.top - 24, w: 180, h: 90 + (m.journey!.list!.ways.length || 1) * 18 });
  const p = m.mapPick;
  if (!prompt && p) {
    const dist = e.pickDistance(p), info = p.id && e.system && dist < .01 * (e.sphere(p.id)?.radiusM ?? 0) ? 'Here' : say.length(dist) + ' from you';
    const w = Math.min(f.edge - 12, Math.max(measure(p.name) + 16, measure(p.what ?? ''), measure(info)));
    const panel = { x: f.edge - w, y: f.top - 4, w, h: 40 };
    if (legend && panel.x < legend.x + legend.w) panel.y = Math.max(panel.y, legend.y + legend.h);
    taken.push(panel);
    let y = panel.y + 4;
    const title = fit(p.name, w - 16);
    if (p.mapKind) drawKindIcon(d, p.mapKind, f.edge - measure(title) - 9, y + 3, KIND_COLOR[p.mapKind]);
    d.textEnd(title, f.edge, y, GREEN);
    y += 12;
    if (p.what) { d.textEnd(fit(p.what, w), f.edge, y, WHITE); y += 12; }
    d.textEnd(fit(info, w), f.edge, y, GREY);
  }
  names(d, said, taken);
}
