import { convertVector } from '../core/frames';
import { placeOf, toward } from '../kinds/planet/maps/flat';
import { bodyOf } from '../universe/systems/record';
import { ofGas } from './facts';
import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { add, unit, type V3 } from './travel';

export interface LandingSpot { latDeg: number; lonDeg: number; heightM?: number }
export interface MapAction { id: string; label: string; run(): void }

export function canLand(e: Engine, id: string) {
  const b = e.record && bodyOf(e.record, id);
  if (b) return b.kind !== 'star' && b.kind !== 'comet' && !ofGas(b);
  return !!e.drawnFrames.solid?.some(s => s.frame.id.endsWith('/' + id)) && !e.drawnSphere(id)?.planet?.giant;
}

export function landingSpot(e: Engine, at: [number, number]) {
  const g = e.globe();
  if (!g.lines.length || !canLand(e, g.id)) return;
  const frame = e.drawnFrames.solid?.find(s => s.frame.id.endsWith('/' + g.id));
  const b = e.drawnSphere(g.id), q = e.pick(...at, g.id);
  if (!frame || !b || !q) return;
  const ray = add(q, b.position, -1);
  const {lat, lon} = placeOf(unit(convertVector(ray, e.shownSystem!.frame, frame.ground)));
  return { id: g.id, spot: {latDeg: lat, lonDeg: lon} };
}

export function groundPoint(e: Engine, id: string, spot: LandingSpot): V3 | null {
  const frame = e.drawnFrames.solid?.find(s => s.frame.id.endsWith('/' + id));
  const b = e.drawnSphere(id);
  if (!b || !frame) return null;
  const up = convertVector(toward(spot.latDeg, spot.lonDeg), frame.ground, e.shownSystem!.frame);
  return add(b.position, up, b.radiusM);
}

export function degrees({latDeg, lonDeg}: LandingSpot) {
  return Math.abs(latDeg).toFixed(2) + '° ' + (latDeg < 0 ? 'S ' : 'N ') + Math.abs(lonDeg).toFixed(2) + '° ' + (lonDeg < 0 ? 'W' : 'E');
}

export function land(m: Digicam, p: MapPick) {
  const e = m.engine!;
  m.mapPick = null;
  e.goAtOnce(p);
  const at = p.spot;
  if (at?.heightM !== undefined) e.land(at.latDeg, at.lonDeg, at.heightM);
  else m.heard(e.landWell(at?.latDeg, at?.lonDeg), 'The landing did not begin');
  if (at) m.tell(p.name);
  m.mode = e.mode;
  m.touch();
}

export function turnMap(m: Digicam, p: MapPick) {
  const e = m.engine!;
  e.turnMap(p);
  m.mode = e.mode;
  m.touch();
}

export function actions(m: Digicam, p: MapPick): MapAction[] {
  const e = m.engine!, id = p.id, rows: MapAction[] = [];
  const add = (id: string, label: string, run: () => void) => rows.push({id, label, run});
  if (!p.spot) add('go', 'Go there', () => m.goPick());
  if (id && canLand(e, id)) add('land', 'Land', () => land(m, p));
  const at = p.spot && id ? groundPoint(e, id, p.spot) : e.pickPoint(p);
  if (at) {
    add('turn', 'Turn map here', () => turnMap(m, p));
    add('measure', 'Measure from here', () => {
      if (!m.measure) m.act('measure');
      if (!m.measure) return;
      m.measure.kind = 1;
      m.measure.points.push(at);
    });
  }
  if (id && e.record && e.valuesOf(id).length) add('edit', 'Edit', () => m.open('body', { slot: id }));
  if (at && !p.visit) add('save', 'Save place', () => {
    turnMap(m, p);
    m.act('bookmark');
  });
  const leaf = id && m.guide?.forBody(id);
  if (leaf) add('guide', 'Guide page', leaf);
  return rows;
}
