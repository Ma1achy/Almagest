import * as det from '../../../../../../core/math/det';
import { type GalaxyStructureContext } from '../../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../../subsystems/disc/warp';
import type { ProceduralGalaxyParams } from '../../../types';
import { verticalAt } from './vertical';

export function keepPlaces(p: ProceduralGalaxyParams): void {
  if (p.placeThick !== undefined) return;
  p.placeThick = p.thick; p.placeWarp = p.warpStrength ?? 0; p.placeWarpAngle = p.warpAngleDeg ?? 0;
}
export const CHANGES_DISC: readonly string[] = ['thick', 'warpStrength', 'warpAngleDeg'];
export function placeParams(p: ProceduralGalaxyParams): ProceduralGalaxyParams | null {
  if (p.placeThick === undefined) return null;
  const { placeThick, placeWarp = 0, placeWarpAngle = 0, ...rest } = p;
  if (p.thick === placeThick && (p.warpStrength ?? 0) === placeWarp && (!placeWarp || (p.warpAngleDeg ?? 0) === placeWarpAngle)) return null;
  return { ...rest, thick: placeThick, warpStrength: placeWarp, warpAngleDeg: placeWarpAngle };
}

const discs = new WeakMap<GalaxyStructureContext, GalaxyStructureContext>();
export const setPlaceContext = (shown: GalaxyStructureContext, drawnIn: GalaxyStructureContext) => { discs.set(shown, drawnIn); };
export const placeContext = (shown: GalaxyStructureContext) => discs.get(shown) ?? shown;

const plane = (ctx: GalaxyStructureContext, x: number, y: number) => evalYoungMidplaneZ(ctx, det.hypot(x, y), det.atan2(y, x), x, y);
export function carried(from: GalaxyStructureContext, to: GalaxyStructureContext, p: readonly [number, number, number]): [number, number, number] {
  if (from === to) return [...p];
  const kpc = det.hypot(p[0], p[1]) * to.gas!.kpcPerUnit, h = (c: GalaxyStructureContext) => verticalAt(c.gas!.tables.vertical, kpc).H2.rms;
  return [p[0], p[1], plane(to, p[0], p[1]) + (p[2] - plane(from, p[0], p[1])) * h(to) / Math.max(1e-6, h(from))];
}
