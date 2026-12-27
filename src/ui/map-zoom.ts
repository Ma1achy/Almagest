/** The map's one zoom, from a world out to its galaxy: how far the eye is says what it looks at. Plain numbers, m. */
import { cameraEye, clearance, flyBy, type CameraState } from '../core/camera';
import type { PageSession as RendererSession } from '../session/page-session';
import { convertVector } from '../core/frames';
import { toward } from '../kinds/planet/maps/flat';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { add, between, cross, dot, facing, len, round, unit, type Pose, type Rows, type V3 } from './travel';

/** Steps the arrows go by; the wheel passes through all between them. */
export type Step = 0 | .5 | 1 | 2 | 3;
export const STEP_NAMES: Record<Step, string> = { 0: 'World', .5: 'Moons', 1: 'Star system', 2: 'Stars near', 3: 'Galaxy' };
/** A step: its middle, and from how far it fills the picture. */
export interface Stop { step: Step; centre: V3; far: number; until?: number; /** How the eye stands there by itself. */ rows: Rows }

/** What the eye looks at from so far. Between two steps the middle goes over evenly with the distance, so what one leaves never leaps out of the picture. */
export function middleAt(stops: readonly Stop[], far: number): V3 {
  const i = stops.findIndex(s => s.far >= far); if (i === 0) return stops[0]!.centre; if (i < 0) return stops[stops.length - 1]!.centre;
  const a = stops[i - 1]!, b = stops[i]!, k = (far - a.far) / (b.far - a.far); return a.centre.map((x, j) => x + (b.centre[j]! - x) * k) as V3;
}
/** How the eye stands so far off, for who has not turned the map: from one step's stand over to the next one's, by ratios of distance. */
export function standAt(stops: readonly Stop[], far: number): Rows {
  const i = stops.findIndex(s => s.far >= far); if (i === 0) return stops[0]!.rows; if (i < 0) return stops[stops.length - 1]!.rows;
  const a = stops[i - 1]!, b = stops[i]!, t = Math.log(far / a.far) / Math.log(b.far / a.far); return between(a.rows, b.rows, t * t * (3 - 2 * t));
}
export function stepAt(stops: readonly Stop[], far: number): Step {
  const first = stops[0]!;
  if (stops.length > 1 && first.until !== undefined && far > first.until) stops = stops.slice(1);
  return stops.reduce((a, b) => Math.abs(Math.log(b.far / far)) < Math.abs(Math.log(a.far / far)) ? b : a).step;
}

// Speed of light in m/s times a Julian year of 365.25 days.
export const LY = 299792458 * 365.25 * 86400;
export const NEAR_LY = 12;
export const gridShare = .28;

export function savedCamera(s: RendererSession) {
  return { camera: structuredClone(s.camera), focal: s.obs.focalLengthM };
}

export function restoreCamera(s: RendererSession, saved: { camera: CameraState; focal: number | undefined }) {
  const c = s.camera, { width, height } = c;
  for (const k of Object.keys(c)) if (!(k in saved.camera)) Reflect.deleteProperty(c, k);
  Object.assign(c, saved.camera, { width, height });
  if (saved.focal === undefined) delete s.obs.focalLengthM;
  else s.obs.focalLengthM = saved.focal;
}

/** A round length near `about`: 1, 2 or 5 and noughts. */
export function round125(about: number): number { const p = 10 ** Math.floor(Math.log10(about)), m = about / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }

export function plane(e: Engine): [V3, V3] {
  const up: V3 = e.record ? e.session.starSystem.pole : [0, 0, 1];
  const x = unit(cross(up, Math.abs(up[0]) < .8 ? [1, 0, 0] : [0, 1, 0]));
  return [x, unit(cross(up, x))];
}

const stand = (dir: V3, up: V3) => facing([-dir[0], -dir[1], -dir[2]], up);
const galaxyRows = stand(unit([0, -.48, .88]), [0, 0, 1]);

export class MapCamera {
  saved: ReturnType<typeof savedCamera> | null = null;
  world = '';
  private openingSide?: V3;
  mode: 'orbit' | 'fly' = 'orbit';
  far = 0;
  step: Step = 0;
  focus: V3 | null = null;
  turned = false;
  fitted = false;

  constructor(private readonly e: Engine) {}

  name() {
    const e = this.e, c = e.session.camera;
    const distance = e.system ? this.far / e.unitM : len(cameraEye(c));
    if (distance > 8 * e.fit(3)) return 'Galaxies';
    if (!e.system) return e.name();
    return this.step === 3 ? e.galaxyName() : this.step >= 1 ? STEP_NAMES[this.step] : e.called(e.mapWorld);
  }

  stops(): Stop[] {
    const e = this.e, host = e.session.starSystem, w = e.sphere(e.mapWorld)!;
    const own = e.record && host.around(w.id), mid = e.mapMiddle();
    const moons = e.systemMap()?.orbits.filter(o => o.kind === 'moon' && o.about === w.id) ?? [];
    const reach = Math.max(0, ...moons.map(o => Math.max(...o.points.map(p => len(add(p, w.position, -1))))));
    const solid = e.session.flightFrames().solid?.find(b => b.frame.id.endsWith('/' + w.id));
    const up: V3 = solid ? unit(convertVector([0, 0, 1], solid.ground, e.system!.frame)) : [0, 0, 1];
    const over = this.openingSide ??= unit(add(e.you() ?? e.drawnEye(), w.position, -1)), pole: V3 = own ? host.pole : [0, 0, 1];
    const side = add(over, up, -dot(over, up)), x = plane(e)[0];
    const high = unit(add(len(side) > 1e-6 ? unit(side) : x, up, 1.1));
    const above = own ? unit(add(pole, x, .7)) : unit([.25, -.55, .8]), system = stand(above, pole);
    const c = e.view(), width = e.wide(w);
    // A world fills at least 40% of the short side at the world stop (interface/map.test.ts).
    const until = 2 * width * e.focal() / (.4 * Math.min(c.width, c.height));
    const all: Stop[] = [{ step: 0, centre: w.position, far: e.fit(width), rows: stand(over, up), until }];
    if (reach > width) all.push({ step: .5, centre: w.position, far: e.fit(reach, .9), rows: stand(high, up) });
    all.push(
      { step: 1, centre: mid, far: e.fit(own ? own.reach : 1.1 * len(w.position), .9), rows: system },
      { step: 2, centre: mid, far: e.fit(NEAR_LY * LY, .9), rows: system },
      { step: 3, centre: e.heart, far: e.fit(3 * e.unitM), rows: galaxyRows },
    );
    return all.filter((s, i) => all.slice(0, i).every(b => b.far < s.far));
  }

  toStep(i: number): Pose {
    this.focus = null; this.turned = false; this.mode = 'orbit'; this.fitted = true;
    if (!this.e.system) {
      this.far = this.e.fit(3) * this.e.unitM;
      this.step = 3;
      return { at: add([0, 0, 0], galaxyRows[2], this.far / this.e.unitM), rows: galaxyRows };
    }
    const stop = this.stops().reduce((a, b) => Math.abs(b.step - i) < Math.abs(a.step - i) ? b : a);
    this.far = stop.far; this.step = stop.step;
    return { at: add(stop.centre, stop.rows[2], this.far), rows: stop.rows };
  }

  withPlayer<T>(run: () => T, resume: (view: MapCamera) => void) {
    const e = this.e;
    if (!e.mapped) return run();
    const system = e.system?.frame.id;
    e.closeMap();
    try { return run(); }
    finally {
      if (system === e.system?.frame.id) {
        resume(this);
        e.openMap();
      }
    }
  }

  centreOn(p: MapPick): Pose | null {
    const e = this.e;
    if (p.id && e.sphere(p.id)) {
      if (e.record) e.session.starSystem.keep(p.id);
      this.world = p.id;
      const ground = e.session.flightFrames().solid?.find(s => s.frame.id.endsWith('/' + p.id))?.ground;
      this.openingSide = p.spot && ground ? convertVector(toward(p.spot.latDeg, p.spot.lonDeg), ground, e.system!.frame) : undefined;
      return this.toStep(0);
    }
    const at = e.pickPoint(p);
    if (!at) return null;
    const eye = e.drawnEye(), direction = add(eye, at, -1);
    const rows = len(direction) ? stand(direction, [0, 0, 1]) : e.axes();
    this.mode = 'orbit';
    this.fitted = false;
    this.focus = at;
    this.turned = true;
    this.far = len(direction) || this.far;
    return { at: eye, rows };
  }

  modeAt(mode: 'orbit' | 'fly', pose: Pose) {
    this.mode = mode; this.fitted = false;
    const s = this.e.session;
    if (!this.e.system) { s.setCameraMode(mode); return; }
    s.camera.flyVel = [0, 0, 0];
    if (mode === 'orbit') {
      this.focus = add(pose.at, pose.rows[2], -this.far);
      this.turned = true;
    }
  }

  move(pose: Pose, yaw: number, pitch: number, zoom: number, eyes: number, panRight: number, panDown: number): Pose {
    const stops = this.stops(), w = this.e.sphere(this.e.mapWorld)!;
    this.fitted = false;
    this.turned ||= !!(yaw || pitch || panRight || panDown);
    const next = this.far * zoom;
    if (!Number.isFinite(next)) return pose;
    let far = Math.max(eyes, next);
    const rows = this.turned ? round(pose, pose.at, yaw, pitch).rows : standAt(stops, far);
    if (!this.focus && far <= stops[0]!.far) {
      const height = this.e.surfaceHeight(w, rows[2]);
      far = Math.max(far, w.radiusM + height + eyes);
    }
    let centre = this.focus ?? middleAt(stops, far);
    if (panRight || panDown) this.focus = centre = add(add(centre, rows[0], panRight * far), rows[1], panDown * far);
    this.far = far; this.step = stepAt(stops, far);
    return { at: add(centre, rows[2], far), rows };
  }

  flown(eye: V3) {
    const e = this.e;
    if (!e.system) return;
    const frames = e.session.flightFrames(), stops = this.stops();
    this.far = Math.min(clearance(e.session.camera, frames) * e.unitM, len(add(eye, this.focus ?? middleAt(stops, this.far), -1)));
    this.step = stepAt(stops, this.far);
  }

  dolly(back: V3, by: number) {
    const e = this.e, s = e.session, c = s.camera, frames = s.flightFrames();
    const far = e.system ? Math.min(clearance(c, frames), this.far / e.unitM) : len(cameraEye(c));
    flyBy(c, add([0, 0, 0], back, far * Math.expm1(-by)), frames);
    s.markDirty();
  }

  noted() {
    const { far, step, turned, fitted, focus } = this;
    return () => Object.assign(this, { far, step, turned, fitted, focus });
  }
}
