import type { Sphere } from './scene';
import type { V3 } from '../../core/sunlight';
import { each } from '../../core/components';

export const MOONLIT = { from: -0.02, leads: -0.15, high: 0.05 } as const;
// source: What a dull ball (Lambert) sends to a far eye, by the cosine of the angle at the ball between sun and eye: times its albedo, the light on it and (radius / distance)^2.
export const ballPhase = (cos: number): number => { const c = Math.min(1, Math.max(-1, cos)), a = Math.acos(c); return 2 / (3 * Math.PI) * (Math.sin(a) + (Math.PI - a) * c); };
type Lamp = { sphere: Sphere; flux: V3 };
export function moonOver(order: readonly Sphere[], eyeKm: readonly V3[], stars: readonly Lamp[], albedo: (s: Sphere) => V3): Lamp & { leads: boolean } | null {
  const ground = order[0], at = eyeKm[0]!, far = Math.hypot(...at);
  if (!ground || ground.albedo === undefined || !stars.length || far * 1e3 > ground.radiusM * (1 + MOONLIT.high)) return null;
  const sine = (p: V3) => -(p[0] * at[0] + p[1] * at[1] + p[2] * at[2]) / (Math.hypot(...p) * far), day = Math.max(...stars.map(s => sine(eyeKm[order.indexOf(s.sphere)]!)));
  if (day > MOONLIT.from) return null;
  let best: Lamp & { leads: boolean } | null = null, most = 0;
  for (const [i, moon] of order.entries()) {
    if (moon === ground || moon.albedo === undefined || sine(eyeKm[i]!) < -0.02) continue;
    const back = each(k => ground.position[k]! - moon.position[k]!), d = Math.hypot(...back), sent = albedo(moon), flux: V3 = [0, 0, 0];
    for (const s of stars) {
      const to = each(k => s.sphere.position[k]! - moon.position[k]!), l = Math.hypot(...to), k = ballPhase((to[0] * back[0] + to[1] * back[1] + to[2] * back[2]) / (l * d)) * (moon.radiusM / l) ** 2;
      for (let c = 0; c < 3; c++) flux[c]! += s.flux[c]! * sent[c]! * k;
    }
    const here = Math.max(...flux) / d ** 2;
    if (here > most) { most = here; best = { sphere: moon, flux, leads: day < MOONLIT.leads }; }
  }
  return best;
}
