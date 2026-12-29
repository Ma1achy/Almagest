import { childOf } from '../core/chain';
import { at, convert } from '../core/frames';
import { shipItem, shipOf, spaceShip } from '../kinds/space-ship';
import { stationItem, stationOf, spaceStation } from '../kinds/space-station';
import { Namer } from '../names/name';
import { numberOf } from '../names/number';
import type { Where } from '../names/where';
import { neighbours } from '../photometric/deep-field';
import { darkSettings } from '../photometric/observe/dark-matter-look';
import { surroundingGalaxies } from '../photometric/scene/dark-surroundings';
import { galaxyScale } from '../photometric/scene/units';
import { bodyOf } from '../universe/systems/record';
import { kindOf } from './body-words';
import { galaxyOf } from '../session/galaxy-scene';
import type { MapKind, MapShip } from '../session/system-map';
import type { Engine, MapStar, Target } from './engine';
import { add, cross, dot, len, unit, type V3 } from './travel';
import { LY, NEAR_LY, plane, round125 } from './map-zoom';
import * as say from './say';

export interface MapGalaxy { key: string; name: string; kind: string; distance: number; where?: Where; sceneAt: V3; radiusScene?: number; at: [number, number] | null; sizePx: number }
export interface NamedShip extends MapShip { name: string }
export interface MapPick {
  spot?: import('./map-actions').LandingSpot;
  visit?: (instant: boolean) => void;
  key?: string;
  id?: string; ship?: NamedShip; star?: MapStar; galaxy?: MapGalaxy; at?: V3; name: string; what?: string; mapKind?: MapKind; distance: number }
export function craftRadius(s: NamedShip) {
  const { sunWm2, shade } = s.round;
  return s.craft === 'space-station'
    ? spaceStation.reachM(stationItem(0, s.place, stationOf(s.seed, { sunWm2, shade })))
    : spaceShip.reachM(shipItem(0, s.place, shipOf(s.seed, { sunWm2 })));
}

export function scenePoint(e: Engine, point: readonly [number, number, number]): V3 {
  return e.shownSystem ? convert(at(e.drawnFrames.scene, point), e.shownSystem.frame).offset : [...point];
}

const local = new WeakMap<Engine, { key: string; list: Omit<MapGalaxy, 'at' | 'sizePx' | 'distance'>[] }>();

export function galaxiesAround(e: Engine): MapGalaxy[] {
  const { universe, params, obs } = e.session, c = e.drawnCamera();
  const pixel = (x: number, y: number): [number, number] | null => x >= 0 && y >= 0 && x < c.width && y < c.height ? [x, y] : null;
  const distance = (pos: V3) => e.span(e.you() ?? e.drawnEye(), pos);
  if (universe?.ready) return universe.targets(24, c).filter(g => g.key !== universe.stage.key).map(g => ({
    key: g.key, name: numberOf(g.where) ?? 'Galaxy', kind: g.kind[0]!.toUpperCase() + g.kind.slice(1),
    distance: distance(scenePoint(e, g.sceneAt)), where: g.where, sceneAt: g.sceneAt,
    at: pixel(g.x, g.y), sizePx: g.size,
  }));
  const seed = params.seed >>> 0, scale = galaxyScale(params);
  const dark = obs.darkMatter, web = dark && darkSettings(obs).web;
  const key = [e.universe, seed, scale, dark, obs.darkMatterPlace, web].join('/');
  let data = local.get(e);
  if (data?.key !== key) {
    const raw = dark ? surroundingGalaxies(seed, obs.darkMatterPlace, web) : neighbours(seed);
    const namer = new Namer(null, e.universe);
    const list = raw.map((m, i) => {
      const galaxy = { scene: 'neighbour', seed: childOf(seed, 'galaxy', i) };
      const name = namer.name({ galaxy })!.name;
      const sceneAt: V3 = [m.x / scale, m.y / scale, m.z / scale];
      return { key: 'local:' + galaxy.seed, name, kind: 'Galaxy', sceneAt, radiusScene: m.re / scale };
    });
    local.set(e, data = { key, list });
  }
  return data.list.map(g => {
    const pos = scenePoint(e, g.sceneAt), p = e.project(pos);
    const radius = g.radiusScene! * (e.system ? e.unitM : 1);
    return { ...g, distance: distance(pos), at: p && pixel(p[0], p[1]), sizePx: p ? radius * e.drawnFocal() / p[2] : 0 };
  }).sort((a, b) => b.sizePx - a.sizePx);
}

export function rings(e: Engine): [string, (a: number) => V3][] {
  const out: [string, (a: number) => V3][] = [], scene = e.session.flightFrames().scene, m = e.unitM;
  if (!e.system || e.mapStep === 3) {
    const at = (p: V3) => e.system ? convert({ frame: scene, cell: [0, 0, 0], offset: p }, e.system!.frame).offset as V3 : p, step = 10000 * LY / m;
    for (let i = 1; i <= 5; i++) out.push([say.length(i * step * m), a => at([i * step * Math.cos(a), i * step * Math.sin(a), 0])]); return out;
  }
  if (e.mapStep === 2) {
    const mid = e.mapMiddle(), far = e.distanceToSystem() || NEAR_LY * LY, step = round125(far * .16 / LY) * LY, [x, y] = plane(e);
    for (let i = 1; i <= 3; i++) out.push([say.length(i * step), a => add(add(mid, x, i * step * Math.cos(a)), y, i * step * Math.sin(a))]); return out;
  }
  if (e.mapStep < 1) return out;
  if (e.record) return e.systemMap()!.orbits.filter(o => o.kind === 'planet' || o.kind === 'star').map(o => [o.name, a => o.at(a / (2 * Math.PI))]);
  const step = .5 * 149597870700; for (let i = 1; i <= 4; i++) out.push([say.length(i * step), a => [i * step * Math.cos(a), i * step * Math.sin(a), 0]]);
  return out;
}

export class MapStars {
  private starsOfMap: { key: string; list: MapStar[] } = { key: '', list: [] };
  around(e: Engine, most: number): MapStar[] {
    if (!e.system) return [];
    const mid = e.mapMiddle(), scene = e.session.flightFrames().scene, at = convert({ frame: e.system!.frame, cell: [0, 0, 0], offset: mid }, scene).offset as V3, key = [e.universe, e.session.paramsEpoch, most, e.system.frame.id, ...at.map(x => x.toPrecision(6))].join(); if (this.starsOfMap.key === key && this.starsOfMap.list.length) return this.starsOfMap.list;
    const [x, y] = plane(e), up = unit(cross(x, y)), g = galaxyOf(e.session), namer = new Namer(null, e.universe), own = e.session.starSystem?.star?.seed;
    const list = (e.session.starSystem?.stars(at, most) ?? []).filter(s => s.seed !== own).map(s => { const p = convert({ frame: scene, cell: [0, 0, 0], offset: [...s.at] }, e.system!.frame).offset as V3, d = add(p, mid, -1), high = dot(d, up); return { star: s, at: p, foot: add(p, up, -high), far: len(d) }; }).sort((a, b) => a.far - b.far);
    const bright = new Set([...list].sort((a, b) => b.star.light - a.star.light).slice(0, 12)); this.starsOfMap = { key, list: list.map((s, i) => ({ ...s, name: i < 12 || bright.has(s) ? namer.starWord(g, s.star) : '' })) }; return this.starsOfMap.list;
  }
}

export function targets(e: Engine): Target[] {
  const s = e.shownSystem;
  if (!s) return [];
  const eye = e.drawnEye(), c = e.drawnCamera();
  return (e.session.starSystem?.balls(e.session.shownTime) ?? s.spheres).map(b => {
    const p = e.project(b.position), rec = e.record && bodyOf(e.record, b.id);
    const mapKind: MapKind = rec ? rec.kind : b.albedo === undefined ? 'star' : b.id === 'moon' ? 'moon' : 'planet';
    return { id: b.id, name: e.called(b.id), kind: kindOf(b, e.record), mapKind, sun: b.albedo === undefined, distance: Math.max(0, len(add(eye, b.position, -1)) - b.radiusM), at: p && p[0] >= 0 && p[1] >= 0 && p[0] < c.width && p[1] < c.height ? [p[0], p[1]] as [number, number] : null };
  }).sort((a, b) => a.distance - b.distance);
}

export function pickPoint(e: Engine, p: MapPick): V3 | null {
  if (p.id) return e.drawnSphere(p.id)?.position ?? null;
  if (p.ship) return e.systemMap()?.ships.find(s => s.id === p.ship!.id)?.at ?? null;
  const scene = p.star?.star.at ?? p.galaxy?.sceneAt;
  return scene ? scenePoint(e, scene) : p.at ?? null;
}

export function pickDistance(e: Engine, p: MapPick): number {
  if (p.id && e.system && e.sphere(p.id)) return e.fromYou(p.id);
  const q = e.pickPoint(p);
  return q ? e.span(e.you() ?? e.drawnEye(), q) : p.distance;
}
