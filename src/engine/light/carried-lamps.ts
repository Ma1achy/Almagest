/**
 * The two lamps that go with the camera: a flashlight that stays on, and the flash that fires with a photo. Both are lamps of the engine's one list (surface/lamps.ts), told on the view's axes: right, up, back.
 */
import type { ObsState } from '../../makers/galaxy/types';
import type { V3 } from '../../core/matter-types';
import { type Group, type Lamp, pointed } from '../surface/lamps';

export type Torch = NonNullable<ObsState['torch']>;
/** The one with a white light, which its rows set. */
export type WhiteTorch = Extract<Torch, { lumens: number }>;
/** Light on a face turned to the Sun over the Earth's air, lux: the 19.6 of a lamp's scale (surface/lamps.ts). 1361 W m-2 at 97.8 lm W-1 for its spectrum. */
const SUN_LUX = 1.331e5, SUN = 19.6;
const NM = [610, 550, 465] as const, LUMA = [0.2126, 0.7152, 0.0722] as const;
const planck = (nm: number, K: number) => 1 / (nm ** 5 * Math.expm1(1.438777e7 / (nm * K)));
/** Candela of a black body's colour as a lamp's three numbers: the same lux as so much of the Sun's. */
export function colourOf(candela: number, K: number): V3 { const c = NM.map(l => planck(l, K) / planck(l, 5772)), y = c.reduce((s, x, k) => s + x * LUMA[k]!, 0); return c.map(x => candela * SUN / SUN_LUX * x / y) as unknown as V3; }
/** What a pointed lamp sends at an angle, over what it sends ahead (mist.wgsl `lamp_aims`, without its rings). */
export const beam = (a: number, hot: number, edge: number): number => { const t = Math.min(1, Math.max(0, (a / edge - 0.72) / 0.28)); return a >= edge ? 0 : (0.85 * Math.exp(-((a / hot) ** 2)) + 0.15) * (1 - t * t * (3 - 2 * t)); };
/** Candela straight ahead of a lamp of so many lumens with this beam. */
export function candelaOf(lumens: number, hot: number, edge: number): number { let sum = 0; const n = 400; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * edge; sum += beam(a, hot, edge) * 2 * Math.PI * Math.sin(a) * edge / n; } return lumens / sum; }
/** Held a little beside and under the eye, and turned so that its beam meets the middle of the picture some metres off. m. */
const HAND: V3 = [0.24, -0.16, 0.02], MEETS = 9;
/** Over the lens, as on a small camera. */
const SHOE: V3 = [0.012, 0.045, 0];
/** Of a small camera: guide number in metres at ISO 100, 12; so 246 candela seconds (GN squared over 0.0585 ISO with metres). Colour of its xenon, K; a beam that fills the picture of a wide lens; how long it takes with the shutter at its shortest for it, s. */
export const FLASH = { candelaS: 12 ** 2 / (0.00585 * 100), kelvin: 5600, hot: 0.75, edge: 1.17, seconds: 1 / 60 } as const;
const toward = (at: V3, far: number): V3 => { const d = [-at[0], -at[1], -far - at[2]], l = Math.hypot(...d); return [d[0]! / l, d[1]! / l, d[2]! / l]; };
/** `pose`: another text whenever the camera stands or looks otherwise. `flashS`: for a picture with the flash, how long its shutter is open, s; else null. */
export function carriedLamps(torch: Torch | undefined, flashS: number | null, pose: string): Group[] {
  const out: Group[] = [];
  if (torch) {
    const hot = torch.degrees / 2 * Math.PI / 180, edge = Math.min(1.26, 1.9 * hot + 0.09);
    // One wavelength: as many watts as lumens spread the same way. Among lamps it counts as a white one of 100 lumens a watt would.
    const line = 'um' in torch ? { um: torch.um, watts: candelaOf(torch.watts, hot, edge) } : undefined, i = 'um' in torch ? colourOf(candelaOf(100 * torch.watts, hot, edge), 5000) : colourOf(candelaOf(torch.lumens, hot, edge), torch.kelvin);
    const l: Lamp = { p: HAND, r: 0.02, i, ...line && { line }, cone: { to: toward(HAND, MEETS), hot, edge }, casts: true };
    out.push(pointed(`torch ${edge} ${pose}`, [...HAND], l, l.cone!.to));
  }
  if (flashS) { const l: Lamp = { p: SHOE, r: 0.015, i: colourOf(FLASH.candelaS / flashS, FLASH.kelvin), cone: { to: toward(SHOE, 3), hot: FLASH.hot, edge: FLASH.edge }, casts: true }; out.push(pointed(`flash ${pose}`, [...SHOE], l, l.cone!.to)); }
  return out;
}
/** Whether a photo taken now has the flash: always when it is on or slow; on automatic when what is in the picture has less light than a room by lamplight. `lux`: of the scene, by the meter; null: not known yet. */
export const flashFires = (flash: ObsState['flash'], lux: number | null): boolean => flash === 'on' || flash === 'slow' || flash === 'auto' && lux !== null && lux < 60;
/** How far a lamp of the camera still gives a card a tenth of the light it stands in, m. `lux`: that light; with nothing told, starlight. */
export function lampReachM(kind: 'torch' | 'flash', torch: Torch | undefined, lux = 0.001, flashS: number = FLASH.seconds): number {
  const hot = (torch?.degrees ?? 0) / 2 * Math.PI / 180, cd = kind === 'flash' ? FLASH.candelaS / flashS : torch ? candelaOf('um' in torch ? 100 * torch.watts : torch.lumens, hot, Math.min(1.26, 1.9 * hot + 0.09)) : 0;
  return Math.sqrt(cd / Math.max(0.1 * lux, 0.02));
}
