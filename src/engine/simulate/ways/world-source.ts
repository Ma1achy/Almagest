import { figureRiseM } from '../../../makers/land/planet-sites/land/ground/datum-radius';
import { CELLS, faceOf } from '../../../core/math/geometry/cube';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { groundSourceFromPlanet, type WayGroundSource } from '../../../makers/built/ways/ground-sample';
import { groundOfCell } from '../../run/fields/near';

export interface GroundWorld { readonly address: string; readonly radiusM: number; readonly land: NonNullable<Parameters<typeof groundOfCell>[0]>; readonly pressurePa: number; readonly warmthK: number }
const FINEST = 18;
const levelFor = (radiusM: number, cellM: number): number => Math.max(0, Math.min(FINEST, Math.ceil(Math.log2(4 * radiusM / (CELLS * cellM)))));

export function sourceOfWorld({ address, radiusM, land, pressurePa, warmthK }: GroundWorld): WayGroundSource {
  const levels = new Map<number, WayGroundSource>();
  const madeFor = (level: number): WayGroundSource => {
    const side = 2 ** level, step = (x: number) => Math.min(side - 1, Math.floor((x + 1) * side / 2));
    const page = (dir: Vec3) => { const { face, u, v } = faceOf(dir); return groundOfCell(land, radiusM, { frame: address, level, at: [face, step(u), step(v)] }); };
    const overFigureM = (dir: Vec3, heightM: number) => heightM - figureRiseM(land.datum, radiusM, [...dir]);
    return groundSourceFromPlanet({
      worldAddress: address, radiusM, heightM: dir => overFigureM(dir, page(dir).height(dir)),
      waterSurfaceM: dir => { const levelM = page(dir).water?.(dir) ?? null; return levelM === null ? null : overFigureM(dir, levelM); },
      loose: dir => page(dir).broken(dir), kelvin: dir => page(dir).climate?.(dir).kelvin ?? warmthK, pressurePa: () => pressurePa,
    });
  };
  return {
    worldAddress: address, radiusM,
    sample(dir, cellM, when) {
      const level = levelFor(radiusM, cellM), known = levels.get(level) ?? madeFor(level);
      levels.set(level, known);
      return known.sample(dir, cellM, when);
    },
  };
}
