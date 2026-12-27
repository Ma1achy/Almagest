import { actions, groundPoint, land, landingSpot } from './map-actions';
import { selected, state } from './map-state';
import { picturePick } from './map-find';
export { mark, markBody, picturePick } from './map-find';
export { bottomSheet } from './map-state';
export { reset } from './map-state';
import type { PageEngine as Engine } from './page-engine';
import type { MapStar, Target } from './map-objects';
import type { Digicam, Dir, Duty } from './digicam';
import { obscured } from './map-geometry';
import { LY } from './map-zoom';
import * as say from './say';
import type { MapPick, NamedShip } from './map-targets';

type Pixel = [number, number];
interface Entry {
  pick: MapPick;
  at: Pixel;
  radius: number;
  weight: number;
}

const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

function scaleOf(e: Engine) {
  const c = e.drawnCamera(), ly = LY * e.drawnFocal() / e.distanceToSystem();
  return { stars: ly >= 2 && ly <= 10 * c.width, galaxies: 10000 * ly < 1.5 * c.width };
}

const body = (e: Engine, t: Target): MapPick => ({ id: t.id, name: t.name, mapKind: t.mapKind, distance: e.fromYou(t.id) });
const star = (s: MapStar): MapPick => ({ star: s, name: s.name, distance: s.far, mapKind: 'star' });
const craft = (s: NamedShip): MapPick => ({ ship: s, name: s.name, mapKind: 'ship', distance: 0 });

function describe(e: Engine, p: MapPick): MapPick {
  let { name, what } = p;
  if (p.id) what = e.describeBody(p.id).what;
  if (p.star) {
    const info = e.starInfo(p.star.star);
    name = p.star.name || info.name;
    what = info.kind + (info.planets ? ', ' + info.planets + (info.planets === 1 ? ' planet' : ' planets') : '');
  }
  if (p.ship) what = (p.ship.craft === 'space-station' ? 'Space station' : 'Ship') + ', ' + say.length(p.ship.heightM) + ' up';
  return { ...p, name, distance: e.pickDistance(p), what };
}

export function entries(e: Engine, marked: MapPick | null): Entry[] {
  const scale = scaleOf(e), c = e.drawnCamera(), out: Entry[] = [], hides = obscured(e);
  const seen = (q: readonly number[] | null) => q && q[0]! >= 0 && q[0]! < c.width && q[1]! >= 0 && q[1]! < c.height;
  if (e.system) {
    const all = e.targets(), positions = new Map(all.map(t => [t.id, t.at]));
    const parents = new Map(e.systemMap()?.bodies.map(b => [b.id, b.about]));
    const centre = e.project(e.mapMiddle());
    const close = (q: Pixel, id?: string | null) => {
      const host = id && positions.get(id);
      return host && apart(q, host) < 8;
    };
    for (const t of all) {
      const p = t.at, b = e.drawnSphere(t.id);
      if (!p || !b || hides(b.position, t.id)) continue;
      const kind = t.mapKind, radius = e.size(t.id) * c.height;
      if (marked?.id !== t.id && !t.sun && radius < 1) {
        if (centre && apart(p, centre) < 4 || close(p, parents.get(t.id))) continue;
      }
      const weight = kind === 'star' ? 90 : kind === 'planet' ? 80 : kind === 'moon' ? 72 : kind === 'dwarf' ? 70 : 66;
      out.push({ pick: body(e, t), at: p, radius, weight });
    }
    for (const s of e.shipsAround()) {
      const q = e.project(s.at);
      if (!q || !seen(q) || hides(s.at)) continue;
      const p: Pixel = [q[0], q[1]];
      if (marked?.ship?.id !== s.id && close(p, s.about)) continue;
      out.push({ pick: craft(s), at: p, radius: 0, weight: 68 });
    }
    if (scale.stars) for (const s of e.starsAround()) {
      const q = e.project(s.at);
      if (q && seen(q) && !hides(s.at)) out.push({ pick: star(s), at: [q[0], q[1]], radius: 0, weight: 60 });
    }
  }
  if (e.sun) {
    const q = e.project(e.sun);
    if (q && seen(q)) out.push({ pick: { at: e.sun, name: 'Sun', what: 'Star', mapKind: 'star', distance: 0 },
      at: [q[0], q[1]], radius: 0, weight: 88 });
  }
  if (scale.galaxies) {
    const centre = e.heart, q = e.project(centre);
    if (q && seen(q) && !hides(centre)) {
      const at: Pixel = [q[0], q[1]], name = e.system ? e.galaxyName() : e.name();
      const pick: MapPick = { name, what: 'Galaxy centre', distance: 0,
        galaxy: { key: 'home', name, kind: 'Galaxy', distance: 0, sceneAt: [0, 0, 0], at, sizePx: 0 } };
      out.push({ pick, at, radius: 0, weight: 89 });
    }
  }
  if (scale.galaxies) for (const g of e.galaxiesAround()) {
    if (!g.at) continue;
    const pick: MapPick = { galaxy: g, name: g.name, what: g.kind, distance: g.distance };
    if (!hides(e.pickPoint(pick)!)) out.push({ pick, at: g.at, radius: g.sizePx, weight: 56 });
  }
  return out;
}

function perPoint(m: Digicam): number { const c = m.engine?.drawnCamera(); return c && globalThis.innerWidth ? c.width / globalThis.innerWidth : 1; }

function hit(m: Digicam, at: Pixel) {
  const e = m.engine!, least = m.hand === 'touch' ? 22 * perPoint(m) : 24;
  let best: MapPick | null = null, score = 1;
  for (const x of entries(e, m.mapPick)) {
    const fraction = apart(x.at, at) / Math.max(x.radius, least);
    if (fraction < score) { score = fraction; best = x.pick; }
  }
  for (const picture of m.pictures.slice(0, 12)) {
    const pick = picturePick(m, picture);
    if (!pick.at || e.hides(pick.at)) continue;
    const q = e.project(pick.at);
    if (q && apart(q, at) / least < score) { best = pick; score = apart(q, at) / least; }
  }
  const p = m.mapPick;
  if (p?.visit && p.at) {
    const q = e.project(p.at);
    if (q && apart(q, at) < least) return p;
  }
  const surface = landingSpot(e, at);
  if (surface && (!best || best.id === surface.id)) {
    const t = e.targets().find(t => t.id === surface.id);
    if (t) return { ...body(e, t), ...surface };
  }
  return best;
}

export function hover(m: Digicam, at: Pixel | null) {
  const s = state(m);
  s.hover = at && !m.page && !m.measure && !m.journey?.list ? hit(m, at) : null;
  m.touch();
}

export function measurePoint(m: Digicam, at: Pixel) {
  const e = m.engine!, p = hit(m, at);
  return p && !p.spot ? e.pickPoint(p) : e.pick(...at);
}

export function select(m: Digicam, at: Pixel) {
  const e = m.engine!, marked = selected(m);
  if (m.page) return m.closePage();
  let best = hit(m, at);
  if (!best && !e.system) {
    const previous = marked?.at && e.project(marked.at);
    if (previous && apart(previous, at) < 24) best = marked;
    else if (!marked) {
      const point = e.pick(...at);
      if (point) best = { at: point, name: 'Here', what: 'Place in galaxy', distance: 0 };
    }
  }
  const first = !best?.spot && m.hand === 'touch' && !samePick(m.mapPick, best);
  if (marked && samePick(marked, best)) {
    if (marked.spot && marked.id) {
      const q = groundPoint(e, marked.id, marked.spot), screen = q && e.project(q);
      if (screen && apart(screen, at) < (m.hand === 'touch' ? 22 : 6) * perPoint(m)) return land(m, marked);
    } else {
      const centre = e.pickScreen(marked);
      if (!best?.spot || centre && apart(centre, at) < 10 * perPoint(m)) return m.goPick();
    }
  }
  m.journey!.list = null;
  m.mapPick = best && describe(e, best);
  if (first && m.mapPick) state(m).touch = state(m).hover = m.mapPick;
  m.sound(best ? 'move' : 'back');
}

export function mapDuty(m: Digicam, e: Engine): Record<Dir, Duty> {
  const out = e.nextStep(1), inn = e.nextStep(-1);
  const step = (s: number) => () => { e.toStep(s); m.mode = e.mode; };
  const scale = scaleOf(e);
  const items = scale.stars ? e.starsAround().filter(s => s.name).slice(0, 12).map(star)
    : scale.galaxies ? entries(e, m.mapPick).filter(x => x.pick.galaxy || x.pick.at).map(x => x.pick)
    : [...e.targets().map(t => body(e, t)), ...e.shipsAround().map(craft)];
  const hop = (d: number) => items.length ? () => {
    const i = items.findIndex(x => samePick(x, m.mapPick));
    const j = i < 0 ? d > 0 ? 0 : items.length - 1 : (i + d + items.length) % items.length;
    m.mapPick = describe(e, items[j]!);
    m.sound('move'); m.touch();
  } : null;
  const p = selected(m), rows = p && actions(m, p), s = state(m);
  const move = (by: number) => () => {
    s.row = (s.row + by + rows!.length) % rows!.length;
    m.touch();
  };
  if (rows?.length) {
    const action = rows[s.row] ?? rows[0]!;
    return {
      left: ['', hop(-1)], right: ['Next', hop(1)],
      up: ['', move(-1)], down: ['', move(1)], set: [action.label, action.run, 'ok'],
    };
  }
  return {
    left: ['', hop(-1)], right: [items.length ? 'Next' : '', hop(1)],
    up: [inn === undefined ? '' : 'In', inn === undefined ? null : step(inn), 'motor'],
    down: [out === undefined ? '' : 'Out', out === undefined ? null : step(out), 'motor'],
    set: [m.mapPick ? 'Go' : '', m.mapPick ? () => m.goPick() : null, 'ok'],
  };
}

export function samePick(a: MapPick | null, b: MapPick | null): boolean {
  if (!a || !b) return false;
  if (a.key || b.key) return a.key === b.key;
  if (a.id || b.id) return a.id === b.id;
  if (a.ship || b.ship) return a.ship?.id === b.ship?.id;
  if (a.star || b.star) return a.star?.star.seed === b.star?.star.seed;
  if (a.galaxy || b.galaxy) return a.galaxy?.key === b.galaxy?.key;
  if (a.at && b.at) return a.at.every((v, i) => v === b.at![i]);
  return false;
}

export function goPick(m: Digicam) {
  const e = m.engine!, p = selected(m);
  if (!p || m.journey!.openPick(p)) return;
  m.mapPick = null;
  e.flyPick(p);
  m.mode = e.mode;
  m.sound('ok');
  m.tell(p.name);
}
