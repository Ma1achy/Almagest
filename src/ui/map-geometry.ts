import { cameraFocalPx, type CameraState } from '../core/camera';
import { convertVector } from '../core/frames';
import type { Sphere } from '../engine/body/scene';
import { gridShare } from './map-zoom';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';
import { add, dot, len, unit, type V3, type Rows } from './travel';

export function projection(c: CameraState, eye: V3, axes: Rows) {
  const f = cameraFocalPx(c) * (c.digitalZoom ?? 1);
  function relative(p: V3): V3 {
    const v = add(p, eye, -1);
    return [dot(axes[0], v), dot(axes[1], v), -dot(axes[2], v)];
  }
  function screen([x, y, z]: V3): V3 {
    return [c.width / 2 + x / z * f, c.height / 2 + y / z * f, z];
  }
  function project(p: V3) {
    const v = relative(p);
    return v[2] > 0 ? screen(v) : null;
  }
  return { relative, screen, project, f, eye };
}

export function behind(eye: V3, q: V3, b: Sphere, radius = b.radiusM) {
  const to = add(b.position, eye, -1), ray = add(q, eye, -1), depth = dot(to, ray);
  if (depth <= 0 || depth >= dot(ray, ray)) return false;
  return len(add(to, ray, -depth / dot(ray, ray))) < radius;
}

export function blockers(e: Engine) {
  const c = e.drawnCamera();
  return e.shownSystem?.spheres.filter(b => e.size(b.id) * c.height >= 6) ?? [];
}

export function obscured(e: Engine) {
  const eye = e.drawnEye(), balls = blockers(e);
  return (q: V3, skipId?: string) => balls.some(b => b.id !== skipId && behind(eye, q, b));
}

export function groundHides(e: Engine, pick: MapPick) {
  const s = e.shownSystem, q = e.pickPoint(pick);
  if (!s || !q) return false;
  const eye = e.drawnEye();
  const ray = add(q, eye, -1), distance = len(ray), dir = unit(ray);
  for (const b of s.spheres) {
    if (b.id === pick.id) continue;
    const start = add(eye, b.position, -1), radius = b.radiusM, height = len(start) - radius;
    if (height >= .05 * radius) {
      if (behind(eye, q, b)) return true;
      continue;
    }
    const nearest = Math.min(distance, Math.max(0, -dot(start, dir)));
    if (len(add(start, dir, nearest)) < .95 * radius) return true;
    // The terrain band is the same as above() in core/camera.ts. End at the outgoing intersection.
    const along = dot(start, dir), discriminant = along ** 2 + (1.05 * radius) ** 2 - dot(start, start);
    const end = Math.min(distance, Math.sqrt(Math.max(0, discriminant)) - along);
    for (let t = 0; t < end;) {
      const v = add(start, dir, t);
      const clearance = len(v) - radius - e.surfaceHeight(b, unit(v));
      if (clearance < 0) return true;
      t += Math.max(1, clearance / 2, t / 32);
    }
  }
  return false;
}

export interface GridLine { points: V3[]; main: boolean; kind: 'lat' | 'lon'; name: string }

export function globe(e: Engine) {
  const lines: GridLine[] = [], c = e.drawnCamera(), frames = e.drawnFrames;
  const empty = { id: '', radiusPx: 0, lines, sees: (_q: V3) => false };
  const scene = e.shownSystem;
  if (!scene) return empty;
  let body: Sphere | undefined, radiusPx = 0;
  for (const b of scene.spheres) {
    if (b.albedo === undefined) continue;
    const p = e.project(b.position);
    if (!p) continue;
    const r = b.radiusM * e.drawnFocal() / p[2];
    if (r > radiusPx && p[0] + r >= 0 && p[1] + r >= 0 && p[0] - r < c.width && p[1] - r < c.height) {
      body = b;
      radiusPx = r;
    }
  }
  const b = body, ground = b && frames.solid?.find(s => s.frame.id.endsWith('/' + b.id))?.ground;
  if (!b || !ground) return empty;
  if (2 * radiusPx < gridShare * Math.min(c.width, c.height)) return { ...empty, id: b.id, radiusPx };
  const eye = e.drawnEye();
  function point(lat: number, lon: number) {
    const a = lat * Math.PI / 180, o = lon * Math.PI / 180;
    const d: V3 = [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)];
    return add(b!.position, convertVector(d, ground!, scene!.frame) as V3, b!.radiusM);
  }
  for (const lat of [-60, -30, 0, 30, 60]) {
    const name = lat ? Math.abs(lat) + '° ' + (lat < 0 ? 'S' : 'N') : 'Equator';
    lines.push({ points: Array.from({ length: 73 }, (_, i) => point(lat, i * 5 - 180)), main: !lat, kind: 'lat', name });
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const name = lon === 0 ? '0°' : lon === -180 ? '180°' : Math.abs(lon) + '° ' + (lon < 0 ? 'W' : 'E');
    lines.push({ points: Array.from({ length: 33 }, (_, i) => point(i * 5 - 80, lon)), main: !lon || lon === -180, kind: 'lon', name });
  }
  return { id: b.id, radiusPx, lines, sees: (q: V3) => dot(add(q, b.position, -1), add(eye, q, -1)) > 0 };
}
