import { add, clamp, cross, dot, len, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { SUBSTANCES } from '../../../../core/physics/matter/substances';
import { PAINT_UM } from '../../../../core/physics/matter/substances/paint';
import { NONE, type MaterialRow } from '../../../../core/physics/matter/types';
import { linearToSrgbScalar } from '../../../../core/physics/light/srgb.twin';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { Sound, SoundHit } from '../../../sound/gives';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { depthColour, keyed } from './sense';
import { heatColour } from './heat';
import { exitanceAt } from './exitance';

const SEEN: Bands = { channels: PAINT_UM.map(um => [[um, 1]]), z: 0 };
// source: PRIOR: warmth closer together than a twentieth is shown as much the same.
const LEAST_SPREAD = 0.05;
export const PICTURE_SENSES = ['eye', 'echo', 'warmth', 'laser'] as const;
export type PictureSense = typeof PICTURE_SENSES[number];
export interface View { readonly fromM: Vec3; readonly forward: Vec3; readonly up: Vec3; readonly width: number; readonly height: number; readonly fovRad: number; readonly reachM: number; readonly cellM: number; readonly heightM: number }
export interface Picture { readonly width: number; readonly height: number; readonly rgba: Uint8ClampedArray<ArrayBuffer> }
export interface Pictures {
  readonly of: Readonly<Record<PictureSense, Picture>>;
  readonly hits: number;
  readonly unknown: Readonly<Record<PictureSense, readonly string[]>>;
  readonly ranges: { readonly laserM: readonly [number, number]; readonly warmthWm2: readonly [number, number] };
}

export function rayThrough({ forward, up, width, height, fovRad }: View, x: number, y: number): Vector3 {
  const ahead = unit(forward), right = unit(cross(ahead, unit(up))), top = cross(right, ahead), half = Math.tan(fovRad / 2);
  const u = (2 * (x + 0.5) / width - 1) * half, v = (1 - 2 * (y + 0.5) / height) * half * height / width;
  return unit(add(add(ahead, scale(right, u)), scale(top, v)));
}

// source: a recipe's parts lie side by side, so their reflectances add by their shares.
export function albedoOf(row: MaterialRow): Vector3 {
  const out: Vector3 = [0, 0, 0];
  let all = 0;
  row.sub.forEach((id, i) => {
    const share = row.share[i]!, substance = id === NONE ? undefined : SUBSTANCES[id];
    if (!substance || !(share > 0)) return;
    all += share;
    PAINT_UM.forEach((um, c) => {
      const at = substance.um.findIndex(x => x >= um), hi = at < 0 ? substance.um.length - 1 : at, lo = Math.max(0, hi - 1);
      const t = substance.um[hi]! > substance.um[lo]! ? clamp((um - substance.um[lo]!) / (substance.um[hi]! - substance.um[lo]!), 0, 1) : 0;
      out[c]! += share * (substance.sent[lo]! + (substance.sent[hi]! - substance.sent[lo]!) * t);
    });
  });
  return all > 0 ? scale(out, 1 / all) : out;
}

interface Pixel { readonly eye?: Vector3; readonly echo?: Vector3; readonly warmth?: number; readonly laser?: number }

export function pictureOf(sound: Sound, light: Answer<LightOf>, view: View): Answer<Pictures> {
  const pixels: Pixel[] = [], unknown: Record<PictureSense, Set<string>> = { eye: new Set(), echo: new Set(), warmth: new Set(), laser: new Set() };
  const said = (sense: PictureSense, fault: AnswerFault) => { unknown[sense].add('what' in fault ? fault.what : fault.kind); };
  let hits = 0;
  for (let y = 0; y < view.height; y++) for (let x = 0; x < view.width; x++) {
    const query = { fromM: view.fromM, direction: rayThrough(view, x, y), reachM: view.reachM, cellM: view.cellM };
    const found = sound.ray(query);
    if (!found.ok) return found;
    if (!found.value) { pixels.push({}); continue; }
    hits++;
    pixels.push(pixelOf(sound, light, view, found.value, query, said));
  }
  const spread = (values: number[]): [number, number] => values.length ? [Math.min(...values), Math.max(...values)] : [0, 1];
  const laserM = spread(pixels.flatMap(p => p.laser === undefined ? [] : [p.laser])), warmthWm2 = spread(pixels.flatMap(p => p.warmth === undefined ? [] : [p.warmth]));
  const bright = pixels.flatMap(p => p.eye ? [Math.max(...p.eye)] : []).sort((a, b) => a - b), white = bright[Math.floor(0.98 * bright.length)] || 1;
  const draw = (colour: (p: Pixel) => Vector3 | undefined): Picture => {
    const rgba = new Uint8ClampedArray(4 * view.width * view.height);
    pixels.forEach((p, i) => rgba.set([...scale(colour(p) ?? [0, 0, 0], 255), 255], 4 * i));
    return { width: view.width, height: view.height, rgba };
  };
  return { ok: true, value: {
    hits, ranges: { laserM, warmthWm2 },
    unknown: { eye: [...unknown.eye], echo: [...unknown.echo], warmth: [...unknown.warmth], laser: [...unknown.laser] },
    of: {
      eye: draw(p => p.eye && p.eye.map(v => linearToSrgbScalar(clamp(v / white, 0, 1))) as Vector3),
      echo: draw(p => p.echo),
      warmth: draw(p => p.warmth === undefined ? undefined : heatColour((p.warmth - warmthWm2[0]) / Math.max(1e-9, warmthWm2[1] - warmthWm2[0], LEAST_SPREAD * warmthWm2[1]))),
      laser: draw(p => p.laser === undefined ? undefined : depthColour(Math.log(p.laser / laserM[0]) / Math.max(1e-9, Math.log(laserM[1] / laserM[0])))),
    },
  } };
}

function pixelOf(sound: Sound, light: Answer<LightOf>, view: View, hit: SoundHit, query: Parameters<Sound['ray']>[0], said: (sense: PictureSense, fault: AnswerFault) => void): Pixel {
  const heightM = view.heightM + len(hit.atM) - len(view.fromM), pixel: { eye?: Vector3; echo?: Vector3; warmth?: number; laser?: number } = { laser: hit.distanceM };
  const echo = sound.echoOf(hit, query, view.heightM);
  if (!echo.ok) said('echo', echo.error);
  else if (echo.value) {
    const { returnedByBand } = echo.value, spread = 1 / Math.max(hit.distanceM, 1) ** 2;
    pixel.echo = keyed([returnedByBand[2]! * spread, returnedByBand[4]! * spread, returnedByBand[7]! * spread]);
  }
  const warm = exitanceAt(light, hit, heightM, view.cellM);
  if (!warm.ok) said('warmth', warm.error);
  else pixel.warmth = warm.value.value;
  const row = sound.matterOf(hit, heightM);
  const local = light.ok ? light.value.at({ direction: unit(hit.atM), heightM, cellM: view.cellM }) : light;
  const incident = local.ok ? local.value.incident({ direction: unit(hit.atM), heightM, cellM: view.cellM }, SEEN) : local;
  if (!row.ok) said('eye', row.error);
  else if (!incident.ok) said('eye', incident.error);
  else {
    const albedo = albedoOf(row.value), facing = Math.max(0, dot(hit.normal, unit(incident.value.sun))) * incident.value.shadow;
    pixel.eye = albedo.map((a, c) => a * (incident.value.directNmgy[c]! * facing + incident.value.skyNmgy[c]!)) as Vector3;
  }
  return pixel;
}
