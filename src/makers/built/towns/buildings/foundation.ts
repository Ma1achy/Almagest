import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { succeeded } from '../../../../core/result';
import type { Answer, Face, Faces } from '../../../../universe/address/faces';
import type { TownPlot } from '../../settlements/town';
import { footprintOf, plotPoint, rangesOf } from './footprint';
import type { PlotFrame } from './gives';

export interface Foundation {
  readonly frame: PlotFrame;
  readonly widthM: number;
  readonly depthM: number;
  readonly undersideM: number;
  heightAt(eastM: number, northM: number): Answer<number>;
}
type Ground = Faces['ground'] extends Face<infer Reading> ? Reading : never;
export type RegionDirection = (centre: Vec3, eastM: number, northM: number, radiusM: number) => readonly [number, number, number];

export function surveyFoundation(plot: TownPlot, ground: Ground, centreDir: Vec3, cellM: number, directionAt: RegionDirection): Answer<Foundation> {
  const footprint = footprintOf(plot);
  if (!footprint.ok) return footprint;
  const { frame, widthM, depthM } = footprint.value;
  const heightAt = (eastM: number, northM: number): Answer<number> => {
    const direction = directionAt(centreDir, eastM, northM, ground.radiusM);
    const sample = ground.at({ direction: [...direction], cellM });
    return sample.ok ? succeeded(sample.value.reliefM) : sample;
  };
  let highestM = -Infinity, lowestM = Infinity;
  // source: towns/buildings/scene.ts, the existing foundation survey uses the corners, edge midpoints and centre.
  const wings = rangesOf(plot, frame);
  if (!wings.ok) return wings;
  const bases = [{ atM: [0, 0] as const, widthM, depthM }, ...wings.value];
  for (const { atM: [x, y], widthM: w, depthM: d } of bases) for (const along of [0, 0.5, 1]) {
    for (const across of [0, 0.5, 1]) {
      const sample = heightAt(...plotPoint(frame, x + w * across, y + d * along));
      if (!sample.ok) return sample;
      highestM = Math.max(highestM, sample.value);
      lowestM = Math.min(lowestM, sample.value);
    }
  }
  return succeeded({ widthM, depthM, frame: { ...frame, originM: [frame.originM[0], frame.originM[1], highestM] },
    undersideM: lowestM - highestM, heightAt });
}
