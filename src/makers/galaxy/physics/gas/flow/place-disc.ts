/**
 * The disc in which places are drawn. A birthplace is a choice among candidates by the density of the gas there, and so are the
 * clusters' places in their cloud. A disc a hair thicker shifts every candidate a little, and now and then another one wins: a
 * complex then jumps by up to 250 pc. So when thickness or warp are edited, the scene remembers the disc it had (placeThick, placeWarp,
 * placeWarpAngle): its places stay drawn there, and are carried to the disc that is shown by their height alone, over its mid-plane, in
 * heights of its molecular layer. They then go steadily up and down. A scene that was never edited is its own such disc, as ever.
 *
 * What it costs: far from the disc it was drawn in, a complex no longer stands exactly on a dense clump of the drawn dust; its own cloud
 * is gathered round it wherever it stands (gather.ts).
 */
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../../subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../../types';
import { verticalAt } from './vertical';

/** Call before an edit of thickness or warp: the places stay those of the disc before the first one. */
export function keepPlaces(p: ProceduralGalaxyParams): void {
  if (p.placeThick !== undefined) return;
  p.placeThick = p.thick; p.placeWarp = p.warpStrength ?? 0; p.placeWarpAngle = p.warpAngleDeg ?? 0;
}
export const CHANGES_DISC: readonly string[] = ['thick', 'warpStrength', 'warpAngleDeg'];
/** Parameters of the disc the places are drawn in; null: this one. */
export function placeParams(p: ProceduralGalaxyParams): ProceduralGalaxyParams | null {
  if (p.placeThick === undefined) return null;
  const { placeThick, placeWarp = 0, placeWarpAngle = 0, ...rest } = p;
  if (p.thick === placeThick && (p.warpStrength ?? 0) === placeWarp && (!placeWarp || (p.warpAngleDeg ?? 0) === placeWarpAngle)) return null;
  return { ...rest, thick: placeThick, warpStrength: placeWarp, warpAngleDeg: placeWarpAngle };
}

const discs = new WeakMap<GalaxyStructureContext, GalaxyStructureContext>();
export const setPlaceContext = (shown: GalaxyStructureContext, drawnIn: GalaxyStructureContext) => { discs.set(shown, drawnIn); };
export const placeContext = (shown: GalaxyStructureContext) => discs.get(shown) ?? shown;

const plane = (ctx: GalaxyStructureContext, x: number, y: number) => evalYoungMidplaneZ(ctx, Math.hypot(x, y), Math.atan2(y, x), x, y);
/** A place drawn in `from` (its placeContext), in the disc `to`. */
export function carried(from: GalaxyStructureContext, to: GalaxyStructureContext, p: readonly [number, number, number]): [number, number, number] {
  if (from === to) return [...p];
  const kpc = Math.hypot(p[0], p[1]) * to.gas!.kpcPerUnit, h = (c: GalaxyStructureContext) => verticalAt(c.gas!.tables.vertical, kpc).H2.rms;
  return [p[0], p[1], plane(to, p[0], p[1]) + (p[2] - plane(from, p[0], p[1])) * h(to) / Math.max(1e-6, h(from))];
}
