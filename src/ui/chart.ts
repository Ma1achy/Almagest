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
function names(d: Dots, said: readonly [string, number, number, number][], taken: Box[]) {
  for (const [text, x, y, c] of said) {
    const w = measure(text), X = Math.round(x), Y = Math.round(y);
    let best: Box | null = null, least = Infinity;
    for (const [i, j] of [[X + 8, Y - 4], [X - 8 - w, Y - 4], [X + 8, Y + 6], [X + 8, Y - 15], [X - 8 - w, Y + 6], [X - 8 - w, Y - 15], [X + 16, Y - 4], [X - 16 - w, Y - 4], [X + 16, Y + 10], [X + 16, Y - 19], [X - 16 - w, Y + 10], [X - 16 - w, Y - 19]] as const) {
      const b = { x: i, y: j, w, h: 10 };
      if (i < 4 || j < 2 || i + w > d.w - 4 || j > d.h - 12 || taken.some(t => t.x < i + w + 3 && i < t.x + t.w + 3 && t.y < j + 10 && j < t.y + t.h)) continue;
      let under = 0; for (let v = j - 1; v < j + 10; v++) for (let u = i - 2; u < i + w + 2; u++) if (d.data[v * d.w + u]) under++;
      if (under < least) { least = under; best = b; }
    }
    if (best) { taken.push(best); d.text(text, best.x, best.y, c); }
  }
}

export function chart(d: Dots, m: Digicam, e: Engine, f: Frame) {
  const shown = e.trip ? 0 : 1, at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
  // Names come last, each on the side of its place where the least lies under it.
  const said: [string, number, number, number][] = [], taken: Box[] = [], name = (text: string, x: number, y: number, c = WHITE) => { said.push([text, x, y, c]); };
  const loop = (p: (a: number) => V3, c: number) => { const way = Array.from({ length: 97 }, (_, i) => at(p(i / 96 * 2 * Math.PI))); if (fitsMap(way, d.w)) dotted(d, way, c); };
  if (shown) {
    const you = e.you(), mark = you && at(you);
    // The way one came, up to where one stands. What lies in another scene, or in a frame that is gone, breaks it.
    if (you && e.came.length > 1) dotted(d, [...e.came.map(p => { const q = e.whereWas(p); return q && at(q); }), mark], WHITE, 3);
    // What is left of a ride that waits, and where its world will be then.
    const ahead = e.ahead; if (ahead) { dotted(d, ahead.line.map(at), GREEN, 2); const end = at(ahead.line[ahead.line.length - 1]!); if (end) { d.ring(end[0], end[1], 4, GREEN); d.dot(end[0], end[1], GREEN); } }
    if (mark) { d.ring(mark[0], mark[1], 4, WHITE); name('You', ...mark); }
    for (const [label, r] of e.rings()) { loop(a => r(a), GREY); // An orbit is named by its world.
      const s = e.systemMap() ? null : at(r(.6)); if (s) name(label, ...s, GREY); }
    if (e.system) {
      const b = e.mapStep === 0 ? e.globe() : null;
      if (b) for (const line of b.lines) { let last: [number, number] | null = null; for (const p of line.points) { const s = b.sees(p) ? at(p) : null; if (s && last) d.line(...last, ...s, line.main ? GREY : FAINT, line.main ? 0 : 2); last = s; } if (line.name) { const q = line.points.find(p => b.sees(p)), s = q && at(q); if (s) name(line.name, ...s, GREY); } }
      for (const t of e.targets()) {
        const s = t.at && toDots(d, e, t.at);
        if (!s) continue;
        const on = m.mapPick?.id === t.id, c = on ? GREEN : WHITE;
        if (e.size(t.id) * d.h < 10) { if (t.sun) { d.rect(s[0] - 1, s[1] - 1, 3, 3, c); d.line(s[0] - 4, s[1], s[0] + 4, s[1], c); d.line(s[0], s[1] - 4, s[0], s[1] + 4, c); } else d.ring(s[0], s[1], t.kind === 'Moon' ? 2 : 4, c); }
        // What is chosen has its brackets, as in the scene.
        if (on) { const b = Math.min(d.h * .4, Math.max(9, e.size(t.id) * d.h + 4)); brackets(d, s[0], s[1], b, b * .85, Math.min(6, b * .5)); if (b < 40) taken.push({ x: s[0] - b, y: s[1] - b * .85, w: 2 * b, h: 1.7 * b }); }
        // The world that fills the map is named in the bottom line.
        if (e.mapStep || e.size(t.id) * d.h < 40) name(t.name, ...s, c);
      }
    } else {
      const s = at([0, 0, 0]);
      if (s) { d.ring(s[0], s[1], 4, WHITE); name(e.name(), ...s); }
      if (e.sun) { const q = at(e.sun); if (q) { d.rect(q[0] - 1, q[1] - 1, 3, 3, WHITE); name('Sun', ...q); } }
    }
    for (const p of m.pictures.slice(0, 12)) { const q = e.whereWas(p), s = q && at(q); if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, ...s, GREY); } }
    if (m.mapPick?.at) { const s = at(m.mapPick.at); if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); } }
    names(d, said, taken);
  }
  if (m.journey!.draw(d, e, f)) return;
  const p = m.mapPick;
  if (p) { d.textEnd(p.name, f.edge, f.top); d.textEnd(p.id && p.distance < .01 * e.sphere(p.id)!.radiusM ? 'Here' : say.length(p.distance) + ' from you', f.edge, f.top + 13, GREY); }
}
