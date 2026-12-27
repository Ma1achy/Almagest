// The nebulae of a galaxy that one would go and look at, with their names. They are the ones the picture holds: the glowing regions round young
// clusters, the shells of dead stars and the planetary nebulae, each with the shape its own record gives it, so that a plain name is a true one.
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { planetaryNebulae, PN_FLOATS } from '../../makers/galaxy/physics/planetary/population';
import { nebulaClass } from '../../makers/galaxy/physics/planetary/shape';
import { ShellKind } from '../../kinds/remnant/population';
import { mix } from '../mix';
import { NEBULA, NEBULA_HOW } from '../words';
import type { V3 } from './where';

export type SightKind = 'glowing nebula' | 'supernova remnant' | 'planetary nebula' | 'bubble';
/** `at`: scene units; `light`: brightest first among its kind. */
export interface Sight { id: string; kind: SightKind; name: string; at: V3; radiusPc: number; light: number }
/** Of each kind, the brightest. */
export const MOST = 48;
/** Words for what is seen, by what the record says of it. Only a region round young stars has no single shape: it hangs there as light on cloud. */
const SHELL: Record<number, string> = { [ShellKind.OLD]: 'shell', [ShellKind.BALMER]: 'shell', [ShellKind.EJECTA]: 'threads', [ShellKind.THREADS]: 'threads', [ShellKind.WIND]: 'ring', [ShellKind.BOW]: 'arch' };
const PLANETARY: Record<string, string> = { round: 'eye', elliptical: 'disc', bipolar: 'hourglass', multipolar: 'flower' };

export function sights(ctx: GalaxyStructureContext, pcPerUnit: number): Sight[] {
  const all: (Omit<Sight, 'name'> & { shape: string; key: number })[] = [], seed = ctx.params.seed >>> 0, best = <T>(l: T[], light: (x: T) => number) => l.map(x => [light(x), x] as const).sort((a, b) => b[0] - a[0]).slice(0, MOST);
  for (const [light, a] of best(ctx.anchors.filter(a => a.kind === 2), a => a.lum1e6Lsun)) { const key = mix(seed, 1, Math.round(a.x * 1e6) >>> 0, Math.round(a.y * 1e6) >>> 0); all.push({ id: `glow-${key}`, kind: 'glowing nebula', at: [a.x, a.y, a.z], radiusPc: a.radius * pcPerUnit, light, shape: 'veil', key }); }
  // Several shells can belong to one blast: the brightest stands for it.
  const blasts = new Map<number, NonNullable<GalaxyStructureContext['remnants']>['shells'][number]>();
  for (const s of ctx.remnants?.shells ?? []) { const was = blasts.get(s.object); if (!was || s.ha + s.o3 > was.ha + was.o3) blasts.set(s.object, s); }
  const wind = (k: number) => k === ShellKind.WIND || k === ShellKind.BOW;
  for (const own of [false, true]) for (const [light, s] of best([...blasts.values()].filter(s => wind(s.kind) === own), s => s.ha + s.o3)) all.push({ id: `shell-${s.object}`, kind: own ? 'bubble' : 'supernova remnant', at: [...s.centre] as V3, radiusPc: s.radiusPc, light, shape: SHELL[s.kind] ?? 'shell', key: mix(seed, 2, s.object >>> 0) });
  const p = planetaryNebulae(ctx), D = PN_FLOATS;
  for (const [light, i] of best(Array.from({ length: p.count }, (_, i) => i), i => p.data[D * i + 4]!)) all.push({ id: `pn-${p.ids[i]}`, kind: 'planetary nebula', at: [p.data[D * i]!, p.data[D * i + 1]!, p.data[D * i + 2]!], radiusPc: p.data[D * i + 3]!, light, shape: PLANETARY[nebulaClass(p.ids[i]!).kind]!, key: mix(seed, 3, p.ids[i]!) });
  // The rule of the names study: a noun for the shape, a word before it that is true or that only tells it from others. No two alike in a galaxy.
  const used = new Set<string>(), H = NEBULA_HOW;
  return all.map(({ shape, key, ...t }) => {
    const u = (lane: number) => mix(key, lane) / 4294967296, from = (l: readonly string[], lane: number) => l[Math.floor(u(lane) * l.length)]!;
    let name = ''; for (let q = 0; q < 48; q++) {
      const how = q < 2 && u(470) < 0.6 ? '' : from([...t.radiusPc > 25 ? H.large : t.radiusPc < 0.4 ? H.small : [], ...t.kind === 'supernova remnant' ? H.old : t.kind === 'glowing nebula' ? H.cool : t.kind === 'planetary nebula' ? H.hot : [], ...H.any], 430 + q);
      name = `${how ? how + ' ' : ''}${from(NEBULA[shape]!, 400 + q)} Nebula`; if (!used.has(name)) break;
    }
    used.add(name); return { ...t, name };
  });
}
