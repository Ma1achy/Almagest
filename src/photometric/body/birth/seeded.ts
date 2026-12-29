/**
 * A disc in which planets form from one 64-bit seed: how heavy its star is, which solved flow it has, how thick, how stirred, how far fallen together (`seeded` of photoreal/tools/objects/planet-discs-2/scenes.py), line by line.
 * Numbers by address: a new draw never changes an old one. The ten of the old sheet are its seeds 1 to 10.
 */
import { Chance } from '../../../universe/systems/chance';
import { BASE_2, streamer, type Birth, type FlowName, type Numbers } from './record';

/** Stream of the old program's draws for discs. */
const DISC = 11;
const KINDS: readonly (readonly [FlowName, number])[] = [['trio', .20], ['chain', .20], ['late', .12], ['arms', .10], ['cavity', .14], ['heavy', .10], ['fed', .14]];
const HEAT: readonly (readonly [number, number])[] = [[.3, 3400], [.6, 3900], [1, 4400], [1.5, 5600], [2.2, 9200]];
/** The seed's 64 bits of the n-th system of the old sheet. */
export const seedOfSheet = (n: number): bigint => BigInt.asUintN(64, 0x9E3779B97F4A7C15n * BigInt(n));
/** The star's mass (suns), and from how many degrees off its pole it is seen, beside the record. */
export function seededBirth(key: bigint): { birth: Omit<Birth, 'kind'>; mass: number; from: number; fallen: boolean } {
  const R = new Chance(Number(key & 0xffffffffn), Number(key >> 32n & 0xffffffffn)), u = (i: number) => R.u(DISC, 100 + i), lg = (i: number, a: number, b: number) => a * (b / a) ** u(i);
  let x = u(0), flow: FlowName = 'fed'; for (const [n, w] of KINDS) { if (x < w) { flow = n; break; } x -= w; }
  const fallen = flow === 'fed' || flow === 'heavy' && u(1) < .6, mass = lg(2, .3, 2.2), i = Math.min(Math.max(HEAT.findIndex(h => h[0] >= mass), 1), HEAT.length - 1), [a, ta] = HEAT[i - 1]!, [b, tb] = HEAT[i]!, teff = ta + (tb - ta) * (mass - a) / (b - a), lum = 1.4 * mass ** 1.9 * (fallen ? 2 : 1);
  const rd = lg(3, 45, 170) * mass ** .2, h100 = 7.4 * (mass / .8) ** -.35 * (.8 + .5 * u(4)), p: Record<string, number> = { sig_s: lg(5, 1.2e-4, 1.6e-3), sig_m: lg(6, 1e-3, 4e-3), rs: .5 * rd, rd, h100, flare: .08 + .17 * u(7), rmap: rd * (.35 + .35 * u(8)), contrast: .35 + 1.2 * u(9), turb: .2 + .35 * u(10), corr: .12 + .3 * u(11),
    cloud: lg(12, 1e-11, 1.6e-10), rot: 6.283 * u(13), inner_tilt: .12 * u(14) ** 2, inner_node: 6.283 * u(15), inner_rag: .2 + .6 * u(16), tau_in: lg(17, 6e-4, 1e-2), hin: .05 + .06 * u(18), edgew: .2 + .4 * u(19), seed: Math.trunc(1 + 2000 * u(20)), halo: lg(21, .002, .02) };
  if (flow === 'cavity') Object.assign(p, { gapmin: .004, rbreak: .43 * p.rmap!, tiltin: .9 * u(22), tiltnode: 6.283 * u(23), hin: .05, tau_in: 6e-4, rmap: .7 * rd });
  let streams: Birth['streams'] = [], jet: NonNullable<Birth['second']>['jet'] = false;
  if (fallen) {
    Object.assign(p, { env: lg(24, 6e-9, 4e-8), cloud: lg(25, 6e-10, 4e-9), cavw: .5 + .6 * u(26), env_rag: .7 + .5 * u(27), fallr: 1.6 * rd, warp: .1 * u(28), tiltnode: 6.283 * u(29) });
    streams = Array.from({ length: 1 + Math.trunc(3 * u(30)) }, (_, i) => streamer(rd * (1 + u(40 + i)), 6.283 * u(44 + i), 2.2 * (u(48 + i) - .5), .03 + .03 * u(52 + i), lg(56 + i, 1.5e-6, 6e-6))); jet = true;
  } else if (u(31) < .45) jet = { light: lg(32, .2, 1.5) };
  return { mass, from: Math.acos(u(34)) * 180 / Math.PI, fallen, birth: { params: { ...BASE_2, ...p } as Numbers, flow, streams, planets: !['heavy', 'fed', 'late'].includes(flow), lum, teff, rim: .05 + .15 * u(33), r0: .7, rmax: 9000, wind: 1, second: { jet, wind: fallen, shown: [.02, .005] } } };
}
