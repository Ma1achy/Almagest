/** Every single star of the galaxy round an eye, not only those in its picture: for a sky that is bent, or seen from a ship in flight. Each with the light its record gives it in the bands in use (tile-cull-count.wgsl, point stars). */
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE, BAND_LUT_N_Z, LUT_AGE, LUT_FLUX } from '../../../../makers/galaxy/spectrum/band-table';
import { RADIATIVE_SPLAT_3D_FLOATS, Word } from '../../../../makers/galaxy/types';
import { SplatArchetype, SplatFlags, SplatProvenance, metaArchetype, metaFlags, metaProvenance } from '../../../../generated/abi';

/** Cells of star_sky (engine/light/lens/view/project.wgsl): longitude and height. */
export const CELLS = [256, 128] as const;
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023, s = h & 32768 ? -1 : 1; return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15)); };
const between = (l: Float32Array, at: number, n: number, x: number): [number, number, number] => { let hi = 1; for (let i = 1; i < n - 1; i++) if (l[at + i]! <= x) hi = i + 1; const a = l[at + hi - 1]!, b = l[at + hi]!; return [hi - 1, hi, Math.min(Math.max((x - a) / Math.max(b - a, 1e-8), 0), 1)]; };
/** nMgy of the star in record `o`, as if the table's distance were its own; `kExt`: extinction of the bands, for the colour of single hot stars. */
export function starLight(s: Float32Array, u: Uint32Array, o: number, lut: Float32Array, kExt: readonly number[]): [number, number, number] {
  const la = s[o + Word.log_amp]!; if (la === -22) return [0, 0, 0];
  const amp = la > 20 ? la : Math.log1p(Math.exp(la)), a = u[o + Word.spec01]!, b = u[o + Word.spec23]!, [i0, i1, f] = between(lut, LUT_AGE, BAND_LUT_N_AGE, half(a & 65535)), [z0, z1, h] = between(lut, 0, BAND_LUT_N_Z, half(a >>> 16)), w = half(b >>> 16);
  const at = (z: number, i: number, c: number) => lut[4 * (BAND_LUT_HEADER_VEC4S + z * BAND_LUT_N_AGE + i) + c]!, row = (i: number, c: number) => at(z0, i, c) * (1 - h) + at(z1, i, c) * h;
  return [0, 1, 2].map(c => {
    let v = amp * (row(i0, c) * (1 - f) + row(i1, c) * f); if (w > -1 && w < 0) v *= Math.exp(8 * w * (kExt[c]! - .86012));
    if (s[o + Word.quat + 3] === 2) { const hot = row(0, c), cool = row(BAND_LUT_N_AGE - 1, c); v *= 1 + s[o + Word.scale]! * Math.min(Math.max(3 * (hot - cool) / Math.max(hot + cool, 1e-30), -.9), .9); }
    return v;
  }) as [number, number, number];
}
/** What decides how much of a source is drawn as a point, as tile-cull-count.wgsl has it. `optics`: the camera's (CameraOpticsUniform); `pixel`: the middle pixel, square arcseconds. */
export interface Detector { optics: Float32Array; pixel: number }
const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
/** resolved_share: `flux`, nMgy as seen. What is left of it is in the march, and so in the far sky. */
export function resolvedShare(flux: readonly number[], { optics: o, pixel }: Detector): number {
  const reads = o[27]!, signal = (flux[0]! * o[16]! + flux[1]! * o[17]! + flux[2]! * o[18]!) * reads, area = Math.max(4, o[1]! * o[1]! / pixel), sky = (o[20]! + o[21]! + o[22]! + 3 * o[23]! ** 2) * reads / o[25]!;
  return smooth(3, 7, signal / Math.sqrt(Math.max(signal + area * sky, 1e-20)));
}
/** Rows of a list that are drawn as points; the rest is marched. */
export function pointRows(s: Float32Array, count: number): Uint32Array {
  const u = new Uint32Array(s.buffer, s.byteOffset, s.length), out: number[] = [];
  for (let i = 0; i < count; i++) { const m = u[i * RADIATIVE_SPLAT_3D_FLOATS + Word.meta]!; if (metaArchetype(m) === SplatArchetype.POINT_STAR || metaFlags(m) & SplatFlags.IS_FOREGROUND_STAR) out.push(i); }
  return Uint32Array.from(out);
}
/** A star measured from the Sun (Hipparcos): its light there holds its dust already, and away from there it is the dust between. The light, and how much of the dust on the way is still to be taken. */
function measured(s: Float32Array, u: Uint32Array, o: number, eye: readonly number[], light: readonly number[], lut: Float32Array, k: readonly number[], detector: Detector | undefined, far: number): { light: number[]; dust: number } {
  const score = half(u[o + Word.spec23]! >>> 16), tau = half(u[o + Word.spec23]! & 65535) / 1.085736, pos = [0, 1, 2].map(i => s[o + Word.pos + i]!), sun = [0, 1, 2].map(i => s[o + Word.quat + i]!), from = (a: readonly number[], b: readonly number[]) => Math.max(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!), 1e-7);
  const distance = from(pos, sun), r = from(pos, eye), dust = smooth(0, .1 * distance, Math.hypot(eye[0]! - sun[0]!, eye[1]! - sun[1]!, eye[2]! - sun[2]!)), la = s[o + Word.log_amp]!, amp = Math.max((la > 20 ? la : Math.log1p(Math.exp(la))) * lut[LUT_FLUX]!, 1e-30);
  const scale = -s[o + Word.dust_or_neb]! * (distance / r) ** 2, flux = (by: number, t: number) => light.map((l, c) => by * l / amp * Math.exp(-t * (k[c]! - 1))), seen = flux(scale, -1 - score + tau), own = flux(scale * Math.exp(tau), -1 - score);
  const share = detector ? (1 - smooth(1 / 30, 1 / 10, 8785 / (4 * Math.PI * 206264.806 ** 2) * 16 * detector.pixel)) * resolvedShare(light.map(l => l * (far / r) ** 2), detector) : 1;
  return { light: seen.map((v, c) => share * (v * (1 - dust) + own[c]! * dust)), dust };
}
export interface StarSky { cells: Uint32Array<ArrayBuffer>; stars: Float32Array<ArrayBuffer>; count: number }
/** `lists`: records, how many, and whether one counts. `eye`: scene units. `far`: scene units at which the table's light is what is seen (the distance it was made for). `past`: nearer than this belongs to the star system by the eye. A list with `rows` has records of all kinds, and only those are stars. */
export function starSky(lists: readonly { records: Float32Array; count: number; weight?: (i: number) => number; rows?: Uint32Array }[], eye: readonly number[], lut: Float32Array, kExt: readonly number[], far: number, past = 0, detector?: Detector): StarSky {
  const stride = RADIATIVE_SPLAT_3D_FLOATS, out: { c: number; v: number[] }[] = [];
  for (const { records: s, count, weight, rows } of lists) {
    const u = new Uint32Array(s.buffer, s.byteOffset, s.length);
    for (let j = 0; j < (rows?.length ?? count); j++) {
      const i = rows ? rows[j]! : j, o = i * stride, w = weight ? weight(i) : 1; if (w <= 0) continue;
      const own = s[o + Word.quat + 3] === 2, d = [0, 1, 2].map(k => s[o + Word.pos + k]! - eye[k]! + (own ? s[o + Word.quat + k]! : 0)), r = Math.hypot(...d); if (!(r > past)) continue;
      const n = d.map(x => x / r), m = u[o + Word.meta]!, at = starLight(s, u, o, lut, kExt); let dust = 1, l = at.map(x => x * w * (far / r) ** 2);
      if (metaArchetype(m) === SplatArchetype.POINT_STAR && half(u[o + Word.spec23]! >>> 16) <= -1) { const seen = measured(s, u, o, eye, at, lut, kExt, detector, far); dust = seen.dust; l = seen.light.map(x => x * w); }
      else if (detector && metaArchetype(m) === SplatArchetype.POINT_STAR && metaProvenance(m) === SplatProvenance.PROCEDURAL_SUB_PSF_LOD && !(metaFlags(m) & SplatFlags.IS_FOREGROUND_STAR)) { const share = resolvedShare(at.map(x => x * (far / r) ** 2), detector); l = l.map(x => x * share); }
      if (!(l[0]! + l[1]! + l[2]! > 0)) continue;
      out.push({ c: Math.min(Math.floor((1 - n[2]!) / 2 * CELLS[1]), CELLS[1] - 1) * CELLS[0] + Math.min(Math.floor((Math.atan2(n[1]!, n[0]!) / (2 * Math.PI) + .5) * CELLS[0]), CELLS[0] - 1), v: [...n, r, ...l, dust] });
    }
  }
  out.sort((a, b) => a.c - b.c); const cells = new Uint32Array(CELLS[0] * CELLS[1] + 1), stars = new Float32Array(Math.max(8 * out.length, 8));
  out.forEach((x, i) => { cells[x.c + 1]!++; stars.set(x.v, 8 * i); }); for (let i = 0; i < cells.length - 1; i++) cells[i + 1]! += cells[i]!;
  return { cells, stars, count: out.length };
}
