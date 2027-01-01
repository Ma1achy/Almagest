import * as det from '../../../../../../core/math/det';
import { params as p } from '../../data/params';
import { MILKY_WAY } from '../../../catalogue/milky-way';
import { atomicColumn, molecularColumn } from '../profiles';
import { verticalPair } from '../flow/vertical';
import { smoothstep01, type GalaxyStructureContext } from '../../../subsystems/disc-pattern';
import { evalYoungMidplaneZ } from '../../../subsystems/disc/warp';
import type { Phase, GasFieldTables } from '../field';
import { bins, turn } from './azimuth';
import { blendRings, radialPair, molecularPhase } from './columns';

export interface Bubble { centre: [number, number, number]; radius: number; north: number; south: number; shell: number }
export function localBubble(ctx: GalaxyStructureContext, kpcPerUnit: number): Bubble | null {
  const strength = ctx.params.localBubble ?? 0;
  if (!(strength > 0)) return null;
  const unit = (pc: number) => strength * pc / 1000 / kpcPerUnit;
  return { centre: [MILKY_WAY.r0Kpc / kpcPerUnit, 0, MILKY_WAY.zSunKpc / kpcPerUnit],
    radius: unit(p.bubbleRadius), north: unit(p.bubbleNorth), south: unit(p.bubbleSouth), shell: unit(p.bubbleShell) };
}
export function bubbleFactor(b: Bubble | null, x: number, y: number, z: number) {
  if (!b) return 1;
  const dx = x - b.centre[0], dy = y - b.centre[1], dz = z - b.centre[2];
  const outside = Math.max(b.radius, b.north, b.south) + Math.max(b.shell, 1e-6);
  if (Math.abs(dx) > outside || Math.abs(dy) > outside || Math.abs(dz) > outside) return 1;
  const plane = dx * dx + dy * dy, h = dz / (dz > 0 ? b.north : b.south);
  const q = Math.sqrt(plane / (b.radius * b.radius) + h * h);
  if (!q) return 0;
  const offset = Math.sqrt(plane + dz * dz) * (1 - 1 / q);
  return smoothstep01(-b.shell / 2, b.shell / 2, offset);
}

type Layer = ReturnType<typeof verticalPair>['a']['HI'];
function slope(a: Float64Array, b: Float64Array, blend: number, i: number) {
  return (1 - blend) * (a[i + 1]! - a[i]!) + blend * (b[i + 1]! - b[i]!);
}

function layerDensity(a: Layer, b: Layer, blend: number, height: number, sigma: number) {
  const step = a.step + blend * (b.step - a.step);
  const u = height / step - .5, j = Math.floor(u);
  if (j >= 15) return 0;
  const left = slope(a.cdf, b.cdf, blend, Math.max(j, 0));
  const right = j >= 14 ? 0 : slope(a.cdf, b.cdf, blend, j + 1);
  return sigma * (left + (u - j) * (right - left)) / (2 * step);
}

export function density(t: GasFieldTables, ctx: GalaxyStructureContext, x: number, y: number, z: number,
  phase?: Phase, bubble?: Bubble | null, radius = det.hypot(x, y)) {
  const r = radius * t.kpcPerUnit, phi = det.atan2(y, x);
  const height = Math.abs(z - evalYoungMidplaneZ(ctx, radius, phi, x, y)) * t.kpcPerUnit * 1000;
  const v = verticalPair(t.vertical, r), pair = radialPair(t, r);
  const u = (phi / turn + 2) * bins - .5;
  const {a, b, f} = pair;
  const hi = phase === undefined || phase === 'HI' ?
    layerDensity(v.a.HI, v.b.HI, v.blend, height, blendRings(a.HI,b.HI,f,u) * atomicColumn(t.profiles,r)) : 0;
  if (phase === 'HI') return hi;
  const molecular = blendRings(a.H2,b.H2,f,u) * molecularColumn(t.profiles,r) / t.profiles.masses.mH2;
  const h2 = phase === 'ep' ? 0 :
    layerDensity(v.a.H2, v.b.H2, v.blend, height, molecularPhase(t, 'H2', pair, molecular));
  if (phase === 'H2') return h2;
  const ep = molecularPhase(t, 'ep', pair, molecular) * det.exp(-height / (1000 * t.epHeight)) / (2000 * t.epHeight);
  if (phase === 'ep') return ep;
  const cavity = bubble === undefined ? localBubble(ctx, t.kpcPerUnit) : bubble;
  const disc = hi * blendRings(a.carrying, b.carrying, f, u) + h2;
  return pair.dg * ((1 - t.ep) * disc + ep) * bubbleFactor(cavity, x, y, z);
}

export function localDust(ctx: GalaxyStructureContext, x: number, y: number, z: number, bubble?: Bubble | null, radius?: number) {
  return density(ctx.gas!.tables, ctx, x, y, z, undefined, bubble, radius);
}
