/**
 * The cloud over an old place (land-makers/cloud.ts) in the march of the air: one body of mist among the others (body/mist.wgsl, sort 4), whose grid lies behind the air's
 * tables and the list of mist, in the same buffer, so that the spheres' march and the light of things both have it without a binding of their own.
 */
import { GLOW_STEPS, hasCloud, makeCloud, type CloudMade } from '../../land-makers/cloud';
import { LAWS, OVER } from '../../ground/effects/index';
import { makeEffect, type EffectMade } from '../../ground/effects/grid';
import { keptOf } from '../../ground/kept';
import { pictureOf, sunOfPicture } from '../../ground/pictures/index';
import { windWaves } from '../../ground/pictures/waves';
import { HEAPS_WORDS, makeHeaps } from '../../weather/heaps';
import { lieOf } from './land/placed';
import { direction } from './land/cube';
import { kelvinOf } from '../../land-makers/lava-places/heat';
import { EAST, NORTH, PLACE } from '../../land-makers/landforms/scene';
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera';
import { PC_PER_KM, convert } from '../../core/frames';
import { noteFault, spawn } from '../../core/spawn';
import { AIR_BYTES, AIR_FLOATS, MIST_BODY, MOST_MIST, WATER_AT } from './air';
import { viewAxes } from './frame';
import { onOld, siteOf } from './land/made';
import type { V3 } from './light';
import type { BodyScene, Sphere } from './scene';
import type { Bands } from './frame';
import { radiance } from './planck';

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!, unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** The axes of a place's plane laid where it is asked, on the world's old axes: up, and east and north level there. */
function level(x: number, y: number): { up: V3; east: V3; north: V3 } { const up: V3 = [0, 1, 2].map(i => PLACE[i]! * Math.sqrt(1 - x * x - y * y) + EAST[i]! * x + NORTH[i]! * y) as unknown as V3, east = unit(cross(cross(up, EAST as V3), up)); return { up, east, north: cross(up, east) }; }
/** The air of a landscape picture (src/ground/pictures): its haze, and its broken cloud if it has some (body/heaps.wgsl). */
export interface PictureMade { words: Uint32Array<ArrayBuffer>; picture: string }
export function makePicture(id: string): PictureMade {
  const p = pictureOf(id), sky = p.heaps ? makeHeaps(p.heaps, sunOfPicture(p)) : new Uint32Array(HEAPS_WORDS); new Float32Array(sky.buffer)[21] = p.stars ?? 0; if (!p.waves) return { picture: id, words: sky };
  // Its waves lie behind the grid; words 17 to 20 of the head say where (21: how bright its stars are), how still the water is, and where the place's middle was.
  const waves = windWaves(p.waves.wind, p.waves.dir, p.waves.longest), words = new Uint32Array(sky.length + waves.length); words.set(sky); words.set(new Uint32Array(waves.buffer), sky.length); words[17] = sky.length; new Float32Array(words.buffer).set([p.waves.still, ...p.waves.from], 18); return { picture: id, words };
}
const madeOf = (site: string): EffectMade | PictureMade | null => site.startsWith('effect ') ? makeEffect(site.slice(7)) : site.startsWith('picture ') ? makePicture(site.slice(8)) : null;
/** The old place whose gas, or `effect …` the picture whose air (src/ground/effects), or `picture …` the one whose sky hangs over this ball. */
export const cloudOf = (s: Sphere): string | null => { if (s.land?.place?.picture) return `picture ${s.land.place.picture}`; if (s.land?.place?.effect) return `effect ${s.land.place.effect}`; const m = s.land?.made && siteOf(s.land.made); return !m ? null : m.site in OVER ? `effect ${m.site}` : hasCloud(m.site) ? m.site : null; };

export class SiteCloud {
  private site = ''; private made: CloudMade | EffectMade | PictureMade | null = null; private worker: Worker | undefined;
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
    const s = scene.spheres.find(cloudOf), site = s ? cloudOf(s)! : ''; if (site === this.site) return;
    this.worker?.terminate(); this.worker = undefined; this.site = site; if (this.made) { this.made = null; this.version++; } if (!s) return;
    const star = scene.spheres.find(x => x.temperatureK > 0)!, to = unit(star.position.map((x, i) => x - s.position[i]!) as unknown as V3), { up, east, north } = level(0, 0), old = onOld(to), ask = { site, sun: [dot(old, east), dot(old, north), dot(old, up)] as const };
    const done = (made: CloudMade | EffectMade | PictureMade) => { this.made = made; this.version++; this.onMade(); };
    if (this.here) { done(madeOf(site) ?? makeCloud(ask)); return; }
    const w = this.worker = spawn('cloud', () => new Worker(new URL('./cloud-worker.ts', import.meta.url), { type: 'module' }), () => { this.worker = undefined; });
    w.onmessage = ({ data }: MessageEvent<{ made: CloudMade | EffectMade | PictureMade } | { error: string }>) => { w.terminate(); this.worker = undefined; if ('error' in data) noteFault('cloud', data.error); else done(data.made); };
    w.postMessage(ask);
  }
  /** Melt that lights it does so in the bands of the picture. */
  colour(bands: Bands): void {
    const m = this.made && 'glow' in this.made ? this.made : null, key = m?.glow === undefined ? '' : JSON.stringify(bands); if (!m || m.glow === undefined) { this.coloured = null; return; }
    if (this.coloured?.of === m && this.coloured.key === key) return; this.coloured = { of: m, key }; this.version++;
    const f = new Float32Array(m.words.buffer, 4 * m.glow, 3 * GLOW_STEPS); for (let k = 0; k < GLOW_STEPS; k++) for (let c = 0; c < 3; c++) f[3 * k + c] = Math.max(-80, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(kelvinOf(k / (GLOW_STEPS - 1), 1), um, bands.z), 0)));
  }
  private coloured: { of: CloudMade | EffectMade; key: string } | null = null;
  /** The list of mist with this one in it. The last of a full list gives way. */
  among(rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, camera: CameraState, frames: FlightFrames): Float32Array<ArrayBuffer> | null {
    const m = this.made, s = scene.spheres.find(cloudOf); if (!m || !s) return rows;
    if ('picture' in m) return this.hung(m, s, rows, scene, camera, frames);
    if ('bodies' in m) return this.stood(m, s, rows, scene, camera, frames);
    const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS), n = Math.min(out[0]!, MOST_MIST - 1); out[0] = n + 1;
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), axes = viewAxes(camera, frames, grounded);
    const seen = (v: V3): V3 => { const w = onOld(v); return axes.map(a => dot(a, w)) as unknown as V3; }, { up, east, north } = level((m.at[0] - m.from[0]) / m.R, (m.at[1] - m.from[1]) / m.R), sag = (m.half[0] ** 2 + m.half[1] ** 2) / (2 * m.R), middle = m.R + m.at[2] - sag / 2, at = onOld(up).map((x, i) => x * middle - eye[i]!), half: V3 = [m.half[0], m.half[1], m.half[2] + sag / 2];
    // The box bends down with the globe: it is so much deeper, and what a height is follows from the way out (mist_store).
    out.set([...axes.map(a => dot(a, at)), 4, ...half, m.most, ...seen(east), m.half[2], ...seen(north), 0, ...seen(up), Math.hypot(...half), 0, 0, -sag / 2, 1], 4 + 4 * MIST_BODY * n);
    return out;
  }
  /** The sky of a picture: always the first row, where body/heaps.wgsl and air_dust look for it. */
  private hung(m: PictureMade, s: Sphere, rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, camera: CameraState, frames: FlightFrames): Float32Array<ArrayBuffer> {
    const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS), place = s.land!.place!, p = pictureOf(m.picture), lie = lieOf(place, direction), level = keptOf(place.maker).level, n = Math.min(out[0]!, MOST_MIST - 1), wide = 4 * MIST_BODY;
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), axes = viewAxes(camera, frames, grounded), seen = (v: readonly number[]) => axes.map(a => dot(a, v)) as unknown as V3;
    out.copyWithin(4 + wide, 4, 4 + wide * n); out[0] = n + 1;
    out.set([...seen(lie.mid.map((z, i) => z * (s.radiusM + level) - eye[i]!)), 9, ...(p.share ?? [1, 1, 1]), p.wet ?? 0, ...seen(lie.x), p.haze.fallsKm, ...seen(lie.y), level / 1e3, ...seen(lie.mid), p.under ?? 1, p.heaps ? 1 : 0, p.by === 'living-ground' ? 1 : 0, p.ripples ? 1 : p.waves ? 2 : 0, 1], 4);
    return out;
  }
  /** The bodies of an effect, each a law of its own over one ground (mist.wgsl, mist_law). */
  private stood(m: EffectMade, s: Sphere, rows: Float32Array<ArrayBuffer> | null, scene: BodyScene, camera: CameraState, frames: FlightFrames): Float32Array<ArrayBuffer> {
    const out = rows ?? new Float32Array(WATER_AT - AIR_FLOATS), place = s.land!.place, lie = place ? lieOf(place, direction) : { mid: onOld(PLACE as V3), x: onOld(EAST as V3), y: onOld(NORTH as V3) }, foot = s.radiusM + (place ? keptOf(place.maker).level : 0);
    const grounded = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, k = grounded.unitPc / PC_PER_KM * 1e3, eye = convert(cameraPlace(camera, frames), grounded).offset.map(x => x * k), axes = viewAxes(camera, frames, grounded), seen = (v: readonly number[]) => axes.map(a => dot(a, v)) as unknown as V3;
    for (const b of m.bodies) {
      const n = Math.min(out[0]!, MOST_MIST - 1); out[0] = n + 1; const at = lie.mid.map((z, i) => z * (foot + b.at[2]) + lie.x[i]! * b.at[0] + lie.y[i]! * b.at[1] - eye[i]!);
      out.set([...seen(at), 8, ...b.half, b.much, ...seen(lie.x), b.a, ...seen(lie.y), LAWS[b.law], ...seen(lie.mid), Math.hypot(...b.half), b.at[0], b.at[1], b.at[2], 1], 4 + 4 * MIST_BODY * n);
    }
    return out;
  }
  destroy(): void { this.worker?.terminate(); }
}
