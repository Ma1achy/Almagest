import { wet } from '../kinds/planet/living/record';
import { livingPlanet } from '../kinds/planet/living/of-body';
import { bodyOf, gravity, luminosity, periodOf } from '../universe/systems/record';
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { ofGas } from './facts';
import { actions, degrees, groundPoint } from './map-actions';
import { drawPortrait } from './map-icons';
import { KIND_LABEL } from './map-key';
import { bottomSheet, selected, state } from './map-state';
import { brackets, toDots } from './over';
import { room, type Frame, type Laid } from './paint';
import * as say from './say';
import { GREEN, GREY, WHITE, fit, measure, type Box, type Dots } from './screen';

function facts(e: Engine, p: MapPick) {
  const system = e.record, b = system && p.id && bodyOf(system, p.id);
  if (!b || !system) return [];
  const lines = ['Radius ' + say.length(b.radius)];
  if (b.kind === 'star') {
    if (b.temperature) {
      lines.push(say.grouped(b.temperature) + ' K');
      // source: IAU 2015 Resolution B3, nominal solar luminosity in W
      lines.push('Light ' + say.value(luminosity(b) / 3.828e26) + ' suns');
    }
  } else {
    lines.push('Gravity ' + say.value(gravity(b)) + ' m/s²');
    const air = ofGas(b) ? 'Hydrogen, helium' : b.air ? 'Air ' + say.value(b.air) + ' Pa' : 'No air';
    lines.push(say.heat(b.warmth) + '   ' + air);
  }
  const year = periodOf(system, b.id);
  if (b.day) lines.push('Day ' + say.duration(Math.abs(b.day)));
  if (isFinite(year)) lines.push('Orbit ' + say.duration(year));
  const moons = system.bodies.filter(q => q.about === b.id && q.kind === 'moon').length;
  const tags = [b.kind !== 'star' && wet(livingPlanet(system, b)) && 'Sea', b.ring && 'Rings', moons && moons + (moons > 1 ? ' moons' : ' moon'), b.twin && 'Twin', b.locked && 'Locked'].filter(Boolean);
  if (tags.length) lines.push(tags.join('   '));
  return lines;
}

export function drawSheet(d: Dots, m: Digicam, e: Engine, f: Frame, taken: Box[], laid?: Laid) {
  if (!m.awake || m.page || m.measure || m.journey?.list) return;
  const p = selected(m), s = state(m);
  if (p) {
    const rows = actions(m, p), vertical = bottomSheet(m, f.W, f.H), compact = vertical || f.H < 360;
    const columns = compact ? 2 : 1, rowHeight = vertical || m.hand === 'touch' ? 32 : 19;
    const w = Math.min(f.W - 16, compact ? 274 : 218), x = vertical ? Math.round((f.W - w) / 2) : f.W - w - 15;
    const lines = facts(e, p);
    const portrait = p.id || p.ship, inset = portrait ? 72 : 0;
    const summary = [p.what, p.spot ? degrees(p.spot) : e.pickPoint(p) && say.length(e.pickDistance(p)) + ' from you'].filter(Boolean) as string[];
    const head = Math.max(portrait ? 68 : 0, (lines.length + summary.length + 1) * 12 + 4);
    const h = head + rowHeight * Math.ceil(rows.length / columns);
    const y = vertical ? Math.max(40, f.H - h - 12) : Math.max(36, Math.min(f.top - 4, f.bottom - h));
    if (vertical) {
      const close = {x: f.W - 58, y: 8, w: 50, h: 30, id: 'map-close', label: 'Back', act: () => m.esc()};
      d.textEnd(close.label, f.W - 10, 21, WHITE);
      laid?.zones.push(close);
      laid?.areas.push(room(close));
      taken.push(close);
    }
    const box = { x, y, w, h };
    taken.push(box);
    laid?.areas.push(room(box));
    if (portrait) drawPortrait(d, e, p, x + 32, y + 32, 64);
    d.text(fit(p.name, w - inset), x + inset, y, GREEN);
    [...summary, ...lines].forEach((line, i) => {
      const left = measure(line) <= w - inset || i < 5 ? inset : 0;
      d.text(fit(line, w - left), x + left, y + (i + 1) * 12, i === 0 ? WHITE : GREY);
    });
    const width = Math.floor(w / columns);
    rows.forEach(({id, label, run}, i) => {
      const X = x + i % columns * width, Y = y + head + Math.floor(i / columns) * rowHeight;
      const on = i === s.row, mid = Y + (rowHeight >> 1);
      if (on) d.icon('tri-right', X + 1, mid - 3, GREEN);
      d.text(label, X + 10, mid - 4, on ? GREEN : WHITE);
      laid?.zones.push({ id: 'map-' + id, label, x: X, y: Y, w: width, h: rowHeight, on, act: run });
    });
  }
  const hover = s.hover;
  for (const q of [p, hover]) {
    if (!q || q === p && !q.spot) continue;
    const at = q.spot && q.id ? groundPoint(e, q.id, q.spot) : e.pickPoint(q);
    if (!at || q.spot && !e.globe().sees(at)) continue;
    const screen = e.project(at);
    if (!screen) continue;
    const [x, y] = toDots(d, e, screen);
    brackets(d, x, y, 9, 8, 4);
    if (q !== hover) continue;
    const kind = q.mapKind ? KIND_LABEL[q.mapKind] : q.what;
    const info = q.spot ? degrees(q.spot) : [kind, say.length(e.pickDistance(q))].filter(Boolean).join('   ');
    const w = Math.max(measure(info), measure(q.name));
    const X = Math.round(Math.max(4, x + w + 16 < d.w ? x + 14 : x - w - 14)), Y = Math.round(Math.max(4, Math.min(d.h - 24, y - 10)));
    d.text(q.name, X, Y, GREEN);
    d.text(info, X, Y + 12, WHITE);
    taken.push({x: X, y: Y, w, h: 24});
  }
}
