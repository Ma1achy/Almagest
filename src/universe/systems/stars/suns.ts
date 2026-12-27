/** Kept single stars with a magnetic skin, as cloud/stars-look-3 looks at them: the Sun, in ultraviolet, in the hydrogen line, behind a covering disc, throwing gas out; a fast red dwarf. */
import { DAY, SUN_KG, SUN_M, type Body, type Spec, type StarSystem } from '../record';

export interface KeptSun { name: string; /** suns, suns, K, days */ mass: number; radius: number; kelvin: number; day: number; staged?: Body['staged'] }
const SUN = { name: 'Sun', mass: 1, radius: 1, kelvin: 5772, day: 25.4, staged: { cycle: .35 } };
export const SUNS = {
  sun: SUN,
  // Covered a little past its edge, as by the Moon at a total eclipse (scenes.py, `v_eclipse`); and as by a coronagraph (`v_cme`).
  'sun-eclipse': { ...SUN, name: 'Sun at a total eclipse', staged: { cycle: .35, mask: [1.02, 1.03] } },
  'sun-ejection': { ...SUN, name: 'Sun throwing out gas', staged: { cycle: .35, mask: [1.55, 1.75], thrown: true } },
  // Later in the cycle (`limb_ha`), and an hour after a flare (`v_flare`).
  'sun-quiet-region': { ...SUN, staged: { cycle: .42 } }, 'sun-flare': { ...SUN, name: 'Sun an hour after a flare', staged: { cycle: .35, flare: .9 } },
  'supergiant-deep': { name: 'Red supergiant', mass: 15, radius: 800, kelvin: 3600, day: 9000, staged: { deep: true } },
  'pulsating-star': { name: 'Pulsating star', mass: 5, radius: 45, kelvin: 5900, day: 60 },
  'red-dwarf': { name: 'Fast red dwarf', mass: .2, radius: .22, kelvin: 3300, day: .8 },
} satisfies Record<string, KeptSun>;
export type SunName = keyof typeof SUNS;
export const isSun = (x: unknown): x is SunName => typeof x === 'string' && Object.hasOwn(SUNS, x);
export function sunSystem(spec: Spec): StarSystem {
  const k: KeptSun = SUNS[spec.compact as SunName];
  return { spec, pairs: [], belts: [], bodies: [{ id: 'A', name: k.name, kind: 'star', make: 'star', about: null, orbit: null, mass: k.mass * SUN_KG, radius: k.radius * SUN_M, temperature: k.kelvin, day: k.day * DAY, tilt: 0, lean: 0, turn: 0, locked: false, warmth: k.kelvin, air: 0, ...(k.staged ? { staged: k.staged } : {}) }] };
}
