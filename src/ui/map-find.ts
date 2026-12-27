import { galaxyOf } from '../session/galaxy-scene';
import { onScreen, targetAt } from './target-at';
import { isAddress, type Where } from '../names/where';
import type { Digicam } from './digicam';
import { brackets, dotted, toDots } from './over';
import type { Frame } from './paint';
import { GREEN, WHITE, measure, type Dots } from './screen';
import { len } from './travel';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { turnMap, type LandingSpot } from './map-actions';
import { scenePoint } from './map-targets';
import type { Picture } from './rows';

export function mark(m: Digicam, p: MapPick) {
  const e = m.engine!;
  e.inspection.forgetPreview();
  m.closePage();
  if (!e.mapped) m.map();
  if (p.key && m.mapPick?.key === p.key || p.id && p.id === m.mapPick?.id && !p.spot && !m.mapPick.spot) return m.goPick();
  m.mapPick = p;
  turnMap(m, p);
}

export function markBody(m: Digicam, id: string, name: string, spot?: LandingSpot) {
  const e = m.engine!;
  if (!e.sphere(id)) return mark(m, {key: id, name, distance: 0, visit: instant => e.go(id, instant)});
  mark(m, {id, name, spot, distance: e.fromYou(id), ...e.describeBody(id)});
}

export function picturePick(m: Digicam, p: Picture): MapPick {
  return { key: 'picture-' + p.id, name: p.name, what: 'Saved place', distance: 0,
    at: m.engine!.whereWas(p) ?? undefined, visit: instant => m.openPicture(p, instant) };
}

export function markWhere(m: Digicam, w: Where, name: string, what: string) {
  const e = m.engine!, u = e.session.universe;
  const p: MapPick = {key: JSON.stringify(w), name, what, distance: 0, visit: instant => {
    if (!e.goWhere(w, instant)) m.tell('No way there', 'amber');
  }};
  const remote = isAddress(w.galaxy) && JSON.stringify(w.galaxy) !== JSON.stringify(galaxyOf(e.session));
  if (w.star && !remote) p.at = scenePoint(e, w.star.at);
  mark(m, p);
  if (remote && isAddress(w.galaxy) && u?.ready) void u.record({galaxy: w.galaxy}).then(record => {
    if (!e.mapped || m.mapPick !== p) return;
    p.at = scenePoint(e, u.scenePosition(record.place));
    turnMap(m, p);
  }, () => { if (m.mapPick === p) m.tell('No way there', 'amber'); });
}

export function drawFindMark(m: Digicam, d: Dots, e: Engine, f: Frame) {
  const r = m.rows()[m.page!.row]; e.inspection.warmRow(r); if (!r) return;
  if (r.spot) {
    const [lat, lon] = r.spot, net = e.netAt(lat, lon); if (!net) return;
    const wide = 190, foot = f.top + 34 + 18 * Math.min(m.rows().length, Math.floor((f.bottom - f.top - 34) / 18)), clear = (x: number, y: number) => !(x > f.right - wide && y > f.top - 26 && y < foot) && !(x > f.cx - 74 && y > f.cy - 64) && y < f.H - 42;
    for (const l of net.lines) dotted(d, l.map(p => { const s = net.sees(p) ? e.project(p) : null; return s && toDots(d, e, s); }), WHITE, 4, clear);
    const s = net.sees(net.at) ? e.project(net.at) : null; if (s) { const [x, y] = toDots(d, e, s); brackets(d, x, y, 7, 7, 3); }
    return;
  }
  const b = r.goal && e.sphere(r.goal); if (!b) return;
  const s = e.project(b.position);
  if (onScreen(e, s)) { const p = toDots(d, e, s), h = Math.max(9, e.size(b.id) * d.h + 5); if (h < d.h * .48 && targetAt(e, b, s)) brackets(d, p[0], p[1], h, h * .85, Math.min(7, h * .5)); return; }
  const way = e.towards(b.position), k = len([way[0], way[1], 0]) || 1, ux = way[0] / k, uy = way[1] / k, t = Math.min((d.w / 2 - 14) / Math.max(1e-6, Math.abs(ux)), (d.h / 2 - 14) / Math.max(1e-6, Math.abs(uy)));
  const x = Math.round(d.w / 2 + ux * t), y = Math.round(Math.min(x > f.cx - 230 ? f.cy - 72 : d.h, d.h / 2 + uy * t));
  const flat = Math.abs(ux) * (d.h / 2 - 14) >= Math.abs(uy) * (d.w / 2 - 14), s1 = Math.sign(flat ? ux : uy) || 1;
  for (let a = 0; a <= 9; a++) for (let c = -Math.round((9 - a) * .75); c <= Math.round((9 - a) * .75); c++) { const o = s1 * (a - 4); d.dot(flat ? x + o : x + c, flat ? y + c : y + o, GREEN); }
  const w = measure(r.name); if (ux > 0) d.text(r.name, x - 12 - w, y - 4, GREEN); else d.text(r.name, x + 12, y - 4, GREEN);
}
