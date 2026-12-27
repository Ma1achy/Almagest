/** What is known of the thing in view, and of what a click chose. It comes with the engine. */
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import { brackets, dotted, toDots } from './over';
import { cap, room, type Frame, type Laid, type Zone } from './paint';
import * as say from './say';
import { GREEN, GREY, WHITE, fit, measure, type Dots } from './screen';

/** Dots from one fact to the next. */
export const LINE = 10;
export class LookPage {
  constructor(private readonly m: Digicam) {}
  draw(d: Dots, e: Engine, f: Frame, laid: Laid) {
    const m = this.m;
    const place = m.typing?.id === 'place' ? m.typing.text : null, own = [e.name(), ...e.facts(), ...(m.further ? e.further() : [])], lines = own.map(t => fit(t, f.edge - 10)), x = Math.max(6, Math.min(f.edge - Math.max(...lines.map(t => measure(t))), f.W - 165)), at = e.placeText(), top = f.top - 8;
    // The maps of a world, one quiet line under what is known of it.
    if (e.hasMaps && place === null) { const y = top + own.length * LINE + 5, k = m.hand === 'touch' ? '' : m.sign('maps'), end = d.text('Maps', x, y); if (k) cap(d, k, end + 4, y - 2); const z: Zone = { id: 'maps', label: 'Maps', x: x - 3, y: y - 4, w: end - x + (k ? measure(k) + 14 : 0) + 6, h: 15, act: () => m.act('maps') }; laid.zones.push(z); laid.areas.push(room(z)); }
    own.forEach((t, i) => {
      const y = top + i * LINE;
      if (place === null || t !== at) { if (place === null || i < own.indexOf(at)) d.text(lines[i]!, x, y, i ? WHITE : GREEN); return; }
      // The place becomes a line to type over; the height is in it.
      const end = d.text(place, x, y), w = Math.max(90, end - x + 8); d.rect(x - 1, y + 10, w, 1, WHITE); d.rect(end + 1, y - 1, 4, 9, GREEN);
      laid.zones.push({ id: 'type-place', label: 'Place', x: x - 3, y: y - 4, w: w + 6, h: 17, act: () => {}, field: { text: place, hint: '' } });
    });
  }
  /** The ball chosen by a click: its brackets, name, distance, and Go. */
  chosen(d: Dots, e: Engine, laid: Laid) {
    const m = this.m;
    if (m.observe!.on) return;
    const star = m.starred(), p = star && e.project(star.at), known = p && e.starInfo(star!), t = known ? { id: '', name: known.name, at: p, distance: 0 } : m.aimed(); if (!t) return;
    const lines = known ? [known.kind, known.planets ? known.planets + (known.planets > 1 ? ' planets' : ' planet') : 'No planets'] : [(t as { kind?: string }).kind ?? '', say.length(t.distance)].filter(Boolean);
    const [x, y] = toDots(d, e, t.at!), s = known ? 11 : Math.min(d.h * .4, Math.max(11, e.size(t.id) * d.h + 5)), w = Math.max(measure(t.name), ...lines.map(l => measure(l))) + 4, down = 11 * lines.length;
    brackets(d, x, y, s, s * .8, Math.min(7, s * .5));
    // Its way round, where the engine knows one.
    const way = known ? [] : e.systemMap()?.orbits.find(o => o.id === t.id)?.points ?? [];
    if (way.length) dotted(d, [...way, way[0]!].map(q => { const p = e.project(q); return p && toDots(d, e, p); }), GREY);
    // Beside it, on the side where there is room.
    const X = Math.round(x + s + 6 + w < d.w - 4 ? x + s + 6 : Math.max(4, x - s - 6 - w)), Y = Math.round(Math.min(d.h - 40, Math.max(4, y - s * .8)));
    d.text(t.name, X, Y, GREEN); lines.forEach((l, i) => d.text(l, X, Y + 11 * (i + 1))); d.icon('tri-set', X, Y + down + 14, GREEN); d.text('Go', X + 8, Y + down + 12, GREEN);
    const z: Zone = { id: 'aim-go', label: 'Go to ' + t.name, x: X - 3, y: Y + down + 7, w: measure('Go') + 14, h: 17, act: () => m.goAim() }; laid.zones.push(z); laid.areas.push(room(z));
  }
}
