import type { LaidCopy, LaidMaterial, LaidMesh, LaidScene } from '../../craft/laid/scene';
import type { Scene } from '../living-ground/kit.ts';
import { WARM } from '../other-peoples/bands.ts';

type Warm = NonNullable<LaidMaterial['warm']>;
const SUN = [0.97, 0, 0.24] as const, FACING = 7, UNDER = -2;
const TALL_M = 60, RISE_K = 16, MOUTH_K = -6;
export const isWarm = (who: string): boolean => who in WARM;
/** Of their own outside, fur and all, K; undefined for a people whose warmth nobody told. */
export const bodyWarmth = (who: string | undefined): number | undefined => who === undefined ? undefined : WARM[who]?.body;

export function warmed(who: string, s: Scene, l: LaidScene): LaidScene {
  const W = WARM[who]!, names = new Map([...(s as unknown as { mats: Map<string, number> }).mats].map(([k, v]) => [v, k]));
  const of = (i: number): number => { const k = names.get(i) ?? ''; return k.startsWith('cover') ? W.body! : W[k.split(':')[1] ?? ''] ?? (/floor/.test(k) ? W.ground! : W.plant ?? W.ground!); };
  const materials: LaidMaterial[] = l.materials.map((m, i): LaidMaterial => ({ ...m, warm: who === 'umbrel' ? [of(i) + UNDER, ...SUN.map(x => x * FACING)] as unknown as Warm : [of(i), 0, 0, 0] })), meshes = [...l.meshes];
  if (who !== 'thrum') return { ...l, materials };
  const tall = l.meshes.map(m => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < m.corners; i++) { const z = m.p[3 * i + 2]!; lo = Math.min(lo, z); hi = Math.max(hi, z); } return hi - lo > TALL_M ? [Math.max(lo, 0), hi] as const : null; }), made = new Map<string, number>(), mats = new Map<string, number>();
  const at = (c: LaidCopy): LaidCopy => {
    const t = tall[c.mesh]; if (!t) return c;
    const z = c.m[11]!, up = c.m[10]!, foot = z + up * t[0], slope = RISE_K / (up * (t[1] - t[0])), key = `${c.mesh},${foot},${slope}`; let n = made.get(key);
    if (n === undefined) made.set(key, n = meshes.push({ ...meshes[c.mesh]!, m: Array.from(l.meshes[c.mesh]!.m, i => { const k = `${i},${foot},${slope}`; let q = mats.get(k); if (q === undefined) mats.set(k, q = materials.push({ ...materials[i]!, warm: [-(of(i) + MOUTH_K), foot, slope, 0] }) - 1); return q; }) } as LaidMesh) - 1);
    return { ...c, mesh: n };
  };
  return { meshes, materials, copies: [...l.copies].map(at) };
}
