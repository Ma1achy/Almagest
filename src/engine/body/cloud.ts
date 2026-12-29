/**
 * The cloud over an old place (makers/land/cloud.ts) in the march of the air: one body of mist among the others (engine/body/shaders/mist.wgsl, sort 4), whose grid lies behind the air's
 * tables and the list of mist, in the same buffer, so that the spheres' march and the light of things both have it without a binding of their own.
 */
import { GLOW_STEPS, hasCloud, makeCloud, type CloudMade } from '../../makers/land/cloud';
import { LAWS, OVER } from '../../makers/ground/effects/index';
import { makeEffect, type EffectMade } from '../../makers/ground/effects/grid';
import { keptOf } from '../../makers/ground/kept';
import { lieOf } from '../../kinds/planet/land/placed';
import { direction } from '../../core/cube';
import { kelvinOf } from '../../makers/land/lava-places/heat';
import { EAST, NORTH, PLACE } from '../../makers/land/landforms/scene';
import { Places } from '../visible';
import { cameraFocalPx, cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { PC_PER_KM, convert } from '../../core/frames';
import { noteFault, spawn } from '../../core/spawn';
import { AIR_BYTES, AIR_FLOATS, MIST_BODY, MOST_MIST, WATER_AT } from './air';
import { viewAxes } from './frame';
import { onOld, siteOf } from '../../kinds/planet/land/made';
import type { V3 } from '../../core/sunlight';
import type { BodyScene, Sphere } from './scene';
import type { Bands } from './frame';
import { radiance } from '../../core/planck';

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The axes of a place's plane laid where it is asked, on the world's old axes: up, and east and north level there. */
function level(x: number, y: number): { up: V3; east: V3; north: V3 } { const up: V3 = [0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - x * x - y * y) + EAST[i]! * x + NORTH[i]! * y) as unknown as V3, east = unit(cross(cross(up, EAST as V3), up)); return { up, east, north: cross(up, east) }; }
/** The old place whose gas, or `effect …` the picture whose air (src/makers/ground/effects) hangs over this ball. */
export const cloudOf = (s: Sphere): string | null => { if (s.land?.place?.effect) return `effect ${s.land.place.effect}`; const m = s.land?.made && siteOf(s.land.made); return !m ? null : m.site in OVER ? `effect ${m.site}` : hasCloud(m.site) ? m.site : null; };

export class SiteCloud {
  readonly mist = new Places();
  private site = ''; private made: CloudMade | EffectMade | null = null; private worker: Worker | undefined;
  /** Changes with the grid: whoever keeps a buffer of the air makes a new one, of `bytes`, and writes `words` behind AIR_BYTES. */
  version = 0;
  constructor(private readonly onMade: () => void, private readonly here?: boolean) {}
  get words(): Uint32Array<ArrayBuffer> | null { return this.made?.words ?? null; }
  /** Of the air's buffer; never without a word behind the tables, for the shader names it. */
  get bytes(): number { return AIR_BYTES + 16 + (this.made ? this.made.words.byteLength : 0); }
  /** How many loose things may fly about (engine/surface/loose.ts). */
  get loose(): number { return this.made && 'loose' in this.made ? this.made.loose : 0; }
  /** Something is still being made. */
  get waits(): boolean { return !!this.site && !this.made && !!this.worker; }
  scene(scene: BodyScene): void {
    const s = scene.spheres.find(cloudOf), site = s ? cloudOf(s)! : '';
    const key = s ? JSON.stringify([scene.frame.id, s.id, site]) : '';
    if (this.site === key) return;
    this.worker?.terminate(); this.worker = undefined; this.site = key;
    if (this.made) { this.made = null; this.version++; }
    if (!s) return;
    const star = scene.spheres.find(x => x.albedo === undefined && x.temperatureK > 0)!;
    const to = unit(star.position.map((x, i) => x - s.position[i]!) as V3);
    const { up, east, north } = level(0, 0), old = onOld(to);
    const ask = { site, sun: [dot(old, east), dot(old, north), dot(old, up)] as const };
    const done = (made: CloudMade | EffectMade) => { this.made = made; this.version++; this.onMade(); };
    if (this.here) { done(site.startsWith('effect ') ? makeEffect(site.slice(7)) : makeCloud(ask)); return; }
    const finish = (w: Worker) => {
      if (this.worker !== w) return false;
      w.terminate(); this.worker = undefined;
      return true;
    };
    try {
      const w: Worker = this.worker = spawn('cloud', () => new Worker(new URL('./cloud-worker.ts', import.meta.url), { type: 'module' }),
        () => { if (finish(w)) this.onMade(); });
      w.onmessage = ({ data }: MessageEvent<{ made: CloudMade | EffectMade } | { error: string }>) => {
        if (!finish(w)) return;
        if ('error' in data) { noteFault('cloud', data.error); this.onMade(); }
        else done(data.made);
      };
      w.postMessage(ask);
    } catch (error) {
      this.destroy();
      noteFault('Cannot start the cloud worker.', String(error));
      this.onMade();
    }
  }
  /** Melt that lights it does so in the bands of the picture. */
  colour(bands: Bands): void {
    const m = this.made && 'glow' in this.made ? this.made : null, key = m?.glow === undefined ? '' : JSON.stringify(bands); if (!m || m.glow === undefined) { this.coloured = null; return; }
    if (this.coloured?.of === m && this.coloured.key === key) return; this.coloured = { of: m, key }; this.version++;
    const f = new Float32Array(m.words.buffer, 4 * m.glow, 3 * GLOW_STEPS); for (let k = 0; k < GLOW_STEPS; k++) for (let c = 0; c < 3; c++) f[3 * k + c] = Math.max(-80, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(kelvinOf(k / (GLOW_STEPS - 1), 1), um, bands.z), 0)));
  }
  private coloured: { of: CloudMade | EffectMade; key: string } | null = null;
  private merge(out: Float32Array<ArrayBuffer>, extra: number[][], camera: CameraState) {
    const n = out[0]!, stride = 4 * MIST_BODY;
    if (n + extra.length <= MOST_MIST) {
      extra.forEach((row, i) => out.set(row, 4 + (n + i) * stride));
      out[0] = n + extra.length;
      return out;
    }
    const focalPx = cameraFocalPx(camera);
    const all = Array.from({ length: n + extra.length }, (_, i) => ({
      key: i < n ? 'item/' + i : this.site + '/' + (i - n),
      row: i < n ? out.slice(4 + i * stride, 4 + (i + 1) * stride) : extra[i - n]!,
    }));
    const kept = this.mist.take(all, MOST_MIST, ({ key, row }) => {
      const reachM = row[19]!, distanceM = Math.hypot(row[0]!, row[1]!, row[2]!);
      return { key, radiusPx: focalPx * reachM / Math.max(reachM, distanceM) };
    });
    kept.forEach(({ row }, i) => out.set(row, 4 + i * stride));
    out[0] = kept.length;
    return out;
  }
  among(rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, camera: CameraState, frames: FlightFrames): Float32Array<ArrayBuffer> | null {
    this.mist.dropped = 0;
    const m = this.made, s = scene.spheres.find(cloudOf); if (!m || !s) return rows;
    if ('bodies' in m) return this.stood(m, s, rows, scene, camera, frames);
    const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS);
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), axes = viewAxes(camera, frames, grounded);
    const seen = (v: V3): V3 => { const w = onOld(v); return axes.map(a => dot(a, w)) as unknown as V3; }, { up, east, north } = level((m.at[0] - m.from[0]) / m.R, (m.at[1] - m.from[1]) / m.R), sag = (m.half[0] ** 2 + m.half[1] ** 2) / (2 * m.R), middle = m.R + m.at[2] - sag / 2, at = onOld(up).map((x, i) => x * middle - eye[i]!), half: V3 = [m.half[0], m.half[1], m.half[2] + sag / 2];
    // The box bends down with the globe: it is so much deeper, and what a height is follows from the way out (mist_store).
    return this.merge(out, [[...axes.map(a => dot(a, at)), 4, ...half, m.most, ...seen(east), m.half[2], ...seen(north), 0, ...seen(up), Math.hypot(...half), 0, 0, -sag / 2, 1]], camera);
  }
  /** The bodies of an effect, each a law of its own over one ground (mist.wgsl, mist_law). */
  private stood(m: EffectMade, s: Sphere, rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, camera: CameraState, frames: FlightFrames): Float32Array<ArrayBuffer> {
    const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS), place = s.land!.place, lie = place ? lieOf(place, direction) : { mid: onOld(PLACE as V3), x: onOld(EAST as V3), y: onOld(NORTH as V3) }, foot = s.radiusM + (place ? keptOf(place.maker).level : 0);
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), axes = viewAxes(camera, frames, grounded), seen = (v: readonly number[]) => axes.map(a => dot(a, v)) as unknown as V3;
    const extra = m.bodies.map(b => {
      const at = lie.mid.map((z, i) => z * (foot + b.at[2]) + lie.x[i]! * b.at[0] + lie.y[i]! * b.at[1] - eye[i]!);
      return [...seen(at), 8, ...b.half, b.much, ...seen(lie.x), b.a, ...seen(lie.y), LAWS[b.law], ...seen(lie.mid), Math.hypot(...b.half), b.at[0], b.at[1], b.at[2], 1];
    });
    return this.merge(out, extra, camera);
  }
  destroy(): void { this.worker?.terminate(); this.worker = undefined; }
}
