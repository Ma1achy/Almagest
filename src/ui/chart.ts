/** The map: the world's net of degrees, the orbits, the things in it, and you. It is drawn once the engine is there, and comes with it. */
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, dotted, toDots } from './over';
import { type Frame } from './paint';
import * as say from './say';
import { FAINT, GREEN, GREY, WHITE, measure, type Box, type Dots } from './screen';
import type { V3 } from './travel';

type Way = readonly ([number, number] | null)[];
/** A way far wider than the map, such as that of two suns round each other seen from among the planets of one, would only be a straight line through it. */
export function fitsMap(way: Way, wide: number) {
  let long = 0;
  for (let i = 1; i < way.length; i++) { const a = way[i - 1], b = way[i]; if (!a || !b) return false; long += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return long < 12 * wide;
}
function names(d: Dots, said: readonly [string, number, number, number, boolean][], taken: Box[]) {
  for (const [text, x, y, c, close] of said) {
    const w = measure(text), X = Math.round(x), Y = Math.round(y);
    let best: Box | null = null, least = Infinity;
    // What names a circle stands right beside it or not at all: farther off it would name the next one.
    for (const [i, j] of close ? [[X + 4, Y - 4], [X - 4 - w, Y - 4]] as const : [[X + 8, Y - 4], [X - 8 - w, Y - 4], [X + 8, Y + 6], [X + 8, Y - 15], [X - 8 - w, Y + 6], [X - 8 - w, Y - 15], [X + 16, Y - 4], [X - 16 - w, Y - 4], [X + 16, Y + 10], [X + 16, Y - 19], [X - 16 - w, Y + 10], [X - 16 - w, Y - 19]] as const) {
      const b = { x: i, y: j, w, h: 10 };
      if (i < 4 || j < 2 || i + w > d.w - 4 || j > d.h - 12 || taken.some(t => t.x < i + w + 3 && i < t.x + t.w + 3 && t.y < j + 10 && j < t.y + t.h)) continue;
      let under = 0; for (let v = j - 1; v < j + 10; v++) for (let u = i - 2; u < i + w + 2; u++) if (d.data[v * d.w + u]) under++;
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

export function chart(d: Dots, m: Digicam, e: Engine, f: Frame) {
  const shown = e.trip?.name === 'Back' ? 0 : 1, at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
  // Names come last, each on the side of its place where the least lies under it, and none under the wheel or the line of words.
  const said: [string, number, number, number, boolean][] = [], taken: Box[] = [{ x: f.cx - 70, y: f.cy - 58, w: f.W, h: f.H }, { x: 0, y: (f.narrow ? f.cy - 74 : f.H - 31) - 6, w: f.W, h: 19 }], name = (text: string, x: number, y: number, c = WHITE, close = false) => { said.push([text, x, y, c, close]); };
  const loop = (p: (a: number) => V3, c: number) => { const way = Array.from({ length: 97 }, (_, i) => at(p(i / 96 * 2 * Math.PI))); if (fitsMap(way, d.w)) dotted(d, way, c); };
  if (shown) {
    const you = e.you(), mark = you && at(you);
    // The way one came, up to where one stands. What lies in another scene, or in a frame that is gone, breaks it.
    if (you && e.came.length > 1) dotted(d, [...e.came.map(p => { const q = e.whereWas(p); return q && at(q); }), mark], WHITE, 3);
    // What is left of a ride that waits, and where its world will be then.
    const ahead = e.ahead; if (ahead) { dotted(d, ahead.line.map(at), GREEN, 2); const end = at(ahead.line[ahead.line.length - 1]!); if (end) { d.ring(end[0], end[1], 4, GREEN); d.dot(end[0], end[1], GREEN); } }
    if (mark && !e.hides(you)) { d.ring(mark[0], mark[1], 6, WHITE); for (let j = -3; j <= 3; j++) { const w = Math.floor(Math.sqrt(11 - j * j)); d.rect(Math.round(mark[0]) - w, Math.round(mark[1]) + j, 2 * w + 1, 1, WHITE); } name('You', ...mark); }
    for (const [label, r] of e.rings()) { loop(a => r(a), GREY); // An orbit is named by its world.
      const s = e.systemMap() && e.mapStep === 1 ? null : at(r(.6)); if (s) name(label, ...s, GREY, true); }
    // Small worlds and comets have theirs too, fainter, and moons round the world the map is of.
    const near = e.mapStep < 1 ? e.mapWorld : ''; for (const o of near ? e.systemMap()?.orbits ?? [] : []) if (o.kind === 'moon' && o.about === near) { const way = o.points.map(p => e.hides(p) ? null : at(p)); dotted(d, way, e.mapStep ? GREY : FAINT); }
    if (e.system && e.mapStep === 1) for (const o of e.systemMap()?.orbits ?? []) if (o.kind === 'dwarf' || o.kind === 'comet') { const way = o.points.map(at); if (fitsMap(way, d.w)) dotted(d, way, FAINT, 6); }
    if (e.system) {
      const b = e.mapStep < 1 && e.size(e.mapWorld) * d.h > 24 ? e.globe() : null;
      if (b) for (const line of b.lines) { let last: [number, number] | null = null; for (const p of line.points) { const s = b.sees(p) ? at(p) : null; if (s && last) d.line(...last, ...s, line.main ? GREY : FAINT, line.main ? 0 : 2); last = s; } if (line.name) { const s = rim(line.points, b.sees, at); if (s) name(line.name, ...s, GREY); } }
      for (const s of e.starsAround()) {
        const p = at(s.at), foot = at(s.foot); if (!p) continue; const on = m.mapPick?.star === s, c = on ? GREEN : WHITE;
        if (s.name && foot) { dotted(d, [foot, p], FAINT, 3); d.rect(Math.round(foot[0]) - 1, Math.round(foot[1]), 3, 1, GREY); }
        if (s.name || on) { d.rect(p[0] - 1, p[1] - 1, 3, 3, c); name(e.nameOfStar(s), ...p, c); } else d.dot(p[0], p[1], GREY); if (on) brackets(d, p[0], p[1], 9, 8, 5);
      }
      if (e.mapStep === 3) { const s = at(e.heart); if (s) { d.ring(s[0], s[1], 4, WHITE); name(e.mapName(), ...s); } }
      // A moon that stands on its world is not told apart from it.
      const all = e.mapStep > 1 ? [] : e.targets(), seat = new Map(e.systemMap()?.bodies.map(b => [b.id, b.about])), place = new Map(all.flatMap(t => t.at ? [[t.id, toDots(d, e, t.at)] as const] : []));
      for (const t of all) {
        const s = t.at && toDots(d, e, t.at);
        if (!s || e.hides(e.sphere(t.id)!.position)) continue;
        const host = t.kind === 'Moon' ? place.get(seat.get(t.id) ?? '') : undefined; if (host && Math.hypot(host[0] - s[0], host[1] - s[1]) < 8) continue;
        const on = m.mapPick?.id === t.id, c = on ? GREEN : WHITE;
        if (e.size(t.id) * d.h < 10) { if (t.sun) { d.rect(s[0] - 1, s[1] - 1, 3, 3, c); d.line(s[0] - 4, s[1], s[0] + 4, s[1], c); d.line(s[0], s[1] - 4, s[0], s[1] + 4, c); } else d.ring(s[0], s[1], t.kind === 'Moon' ? 2 : 4, c); }
        // What is chosen has its brackets, as in the scene.
        if (on) { const b = Math.min(d.h * .4, Math.max(9, e.size(t.id) * d.h + 4)); brackets(d, s[0], s[1], b, b * .85, Math.min(6, b * .5)); if (b < 40) taken.push({ x: s[0] - b, y: s[1] - b * .85, w: 2 * b, h: 1.7 * b }); }
        // The world that fills the map is named in the bottom line.
        if (e.size(t.id) * d.h < 40) name(t.name, ...s, c);
      }
    } else {
      const s = at([0, 0, 0]);
      if (s) { d.ring(s[0], s[1], 4, WHITE); name(e.name(), ...s); }
      if (e.sun) { const q = at(e.sun); if (q) { d.rect(q[0] - 1, q[1] - 1, 3, 3, WHITE); name('Sun', ...q); } }
    }
    for (const p of m.pictures.slice(0, 12)) { const q = e.whereWas(p), s = q && !e.hides(q) && at(q); if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, ...s, GREY); } }
    if (m.mapPick?.at) { const s = at(m.mapPick.at); if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); } }
    names(d, said, taken);
  }
  if (m.journey!.draw(d, e, f)) return;
  const p = m.mapPick;
  if (p) { d.textEnd(p.name, f.edge, f.top); d.textEnd(p.id && p.distance < .01 * e.sphere(p.id)!.radiusM ? 'Here' : say.length(p.distance) + ' from you', f.edge, f.top + 13, GREY); }
}
