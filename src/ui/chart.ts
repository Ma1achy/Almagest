/** The map: the world's net of degrees, the orbits, the things in it, and you. It is drawn once the engine is there, and comes with it. */
import type { Digicam } from './digicam';
import type { Engine } from './engine';
import { brackets, dotted, scaleBar, toDots, type Frame } from './paint';
import * as say from './say';
import { FAINT, GREEN, GREY, WHITE, measure, type Box, type Dots } from './screen';
import type { V3 } from './travel';

export function chart(d: Dots, m: Digicam, e: Engine, f: Frame) {
  const shown = e.trip ? 0 : 1, at = (p: V3) => { const s = e.project(p); return s && toDots(d, e, s); };
  const taken: Box[] = [], name = (text: string, x: number, y: number, c = WHITE) => { const w = measure(text), b = { x: x + 7, y: y - 4, w, h: 10 }; if (b.x + w > d.w - 4) b.x = x - 7 - w; if (b.x < 2 || b.y < 2 || b.y > d.h - 12 || taken.some(t => t.x < b.x + b.w + 3 && b.x < t.x + t.w + 3 && t.y < b.y + b.h && b.y < t.y + t.h)) return; taken.push(b); d.text(text, b.x, b.y, c); };
  const loop = (p: (a: number) => V3, c: number) => dotted(d, Array.from({ length: 97 }, (_, i) => at(p(i / 96 * 2 * Math.PI))), c);
  if (shown) {
    const you = e.you(), mark = you && at(you);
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
        if (e.size(t.id) * d.h < 10) { if (t.kind === 'Star') { d.rect(s[0] - 1, s[1] - 1, 3, 3, c); d.line(s[0] - 4, s[1], s[0] + 4, s[1], c); d.line(s[0], s[1] - 4, s[0], s[1] + 4, c); } else d.ring(s[0], s[1], t.kind === 'Moon' ? 2 : 4, c); }
        // What is chosen has its brackets, as in the scene.
        if (on) { const b = Math.min(d.h * .4, Math.max(9, e.size(t.id) * d.h + 4)); brackets(d, s[0], s[1], b, b * .85, Math.min(6, b * .5)); }
        name(t.name, ...s, c);
      }
    } else {
      const s = at([0, 0, 0]);
      if (s) { d.ring(s[0], s[1], 4, WHITE); name(e.name(), ...s); }
      if (e.sun) { const q = at(e.sun); if (q) { d.rect(q[0] - 1, q[1] - 1, 3, 3, WHITE); name('Sun', ...q); } }
    }
    for (const p of m.pictures.slice(0, 12)) { const q = e.whereWas(p), s = q && at(q); if (s) { d.frame(Math.round(s[0]) - 3, Math.round(s[1]) - 2, 7, 5, WHITE); name(p.name, ...s, GREY); } }
    if (m.mapPick?.at) { const s = at(m.mapPick.at); if (s) { d.ring(s[0], s[1], 5, GREEN); d.dot(s[0], s[1], GREEN); } }
    scaleBar(d, e, 10, d.h - 24);
  }
  const p = m.mapPick;
  if (p) { d.textEnd(p.name, f.edge, f.top); d.textEnd(p.id && p.distance < .01 * e.sphere(p.id)!.radiusM ? 'Here' : say.length(p.distance) + ' from you', f.edge, f.top + 13, GREY); }
}
