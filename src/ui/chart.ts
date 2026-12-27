import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { brackets, dotted, toDots } from './over';
import type { Frame, Laid } from './paint';
import { drawPortrait } from './map-icons';
import { mapColours } from './map-colours';
import { drawSheet } from './map-sheet';
import { selected, state } from './map-state';
import { DIM, FAINT, GREEN, GREY, WHITE, measure, type Box, type Dots } from './screen';
import type { V3 } from './travel';
import { drawKindIcon, drawLegend } from './map-key';
import { drawOrbits } from './map-lines';

import { entries, samePick } from './map-input';
export { KIND_ICON, KIND_LABEL, MAP_KINDS } from './map-key';

type Way = readonly ([number, number] | null)[];
export function fitsMap(way: Way, wide: number) {
  let long = 0;
  for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; if (!a || !b) return false; long += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return long < 12 * wide;
}

interface LabelItem { pick?: MapPick; text: string; x: number; y: number; c: number; close: boolean; weight: number }

function names(d: Dots, e: Engine, said: readonly LabelItem[], taken: Box[]) {
  const ordered = [...said].sort((a, b) => b.weight - a.weight);
  for (const { text, x, y, c, close, pick } of ordered) {
    if (!text) continue;
    const gap = pick ? 12 : 0, w = measure(text) + gap, X = Math.round(x), Y = Math.round(y);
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
    if (best) {
      taken.push(best);
      if (pick) drawPortrait(d, e, pick, best.x + 4, best.y + 3, 9);
      d.text(text, best.x + gap, best.y, c);
    }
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
  const name = (text: string, x: number, y: number, col = WHITE, weight = 50, close = false, pick?: MapPick) => { said.push({ pick, text, x, y, c: col, close, weight }); };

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

  const sm = e.systemMap(), colours = mapColours(e), marked = selected(m), hover = state(m).hover;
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
    if (sm) drawOrbits(d, e, sm.orbits, hover?.id ?? hover?.ship?.id);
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

  const objects = entries(e, marked);
  for (const { at: point, pick, radius, weight } of objects) {
    const [x, y] = toDots(d, e, point), size = radius * d.spanH / c.height, on = samePick(marked, pick);
    const kind = pick.mapKind, col = on ? GREEN : colours.get(pick.id ?? pick.ship?.id ?? '') ?? WHITE;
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
    } else if (kind && size < 10) {
      const room = objects.every(o => o.pick === pick || Math.hypot(o.at[0] - point[0], o.at[1] - point[1]) * d.spanH / c.height >= 20);
      const icon = !room || pick.star ? 9 : kind === 'star' || on ? 23 : 15;
      drawPortrait(d, e, pick, x, y, icon);
      taken.push({ x: x - icon / 2, y: y - icon / 2, w: icon, h: icon });
    }
    if (on) {
      const b = Math.min(d.h * .4, Math.max(9, size + 4));
      brackets(d, x, y, b, b * .85, Math.min(6, b * .5));
      if (b < 40) taken.push({ x: x - b, y: y - b * .85, w: 2 * b, h: 1.7 * b });
    }
    if (!m.page && !samePick(hover, pick) && (size < 50 || on || pick.galaxy)) name(on ? m.mapPick!.name : pick.name, x, y, col, on ? 100 : weight, false, pick.id || pick.ship ? pick : undefined);
  }

  for (const p of m.pictures.slice(0, 12)) {
    const q = e.whereWas(p), s = q && !e.hides(q) && at(q);
    if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, s[0], s[1], GREY, 45); }
  }
  if (m.mapPick?.at && !m.mapPick.mapKind) {
    const s = at(m.mapPick.at);
    if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); }
  }

  drawLegend(d, m, f, taken, laid);
  const prompt = m.journey!.draw(d, e, f, laid);
  if (prompt) taken.push({ x: f.edge - 174, y: f.top - 24, w: 180, h: 90 + (m.journey!.list!.ways.length || 1) * 18 });
  if (!prompt) drawSheet(d, m, e, f, taken, laid);
  if (!m.page) names(d, e, said, taken);
}
