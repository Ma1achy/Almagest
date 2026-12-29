import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { ContactBox } from '../../../life/creatures/growth/builders';
import type { LocalPoint2 } from '../../settlements/units';
import { place, type Frame3 } from '../architecture/buildings/house/roof';
import { plotPoint } from './footprint';
import type { Foundation } from './foundation';
import { roomBox, stairTreadM } from './stairs';

const refuses = failed({ kind: 'outside-law', law: 'building entrance',
  says: 'The approach needs room within the plot for steps that meet the ground.' });

export function fitEntrance(frame: Frame3, widthM: number, stepRiseM: number, ring: readonly LocalPoint2[],
  ground: Foundation,
): Answer<{ solids: readonly ContactBox[]; points: readonly Vec3[] }> {
  const [doorEastM, doorNorthM] = plotPoint(ground.frame, frame.o[0], frame.o[1]);
  const [insideEast, insideNorth] = plotPoint(ground.frame, frame.o[0] + frame.y[0], frame.o[1] + frame.y[1]);
  const runM = Math.max(...ring.map(([eastM, northM]) =>
    (eastM - doorEastM) * (doorEastM - insideEast) + (northM - doorNorthM) * (doorNorthM - insideNorth)));
  const treadM = stairTreadM(stepRiseM);
  if (!(treadM > 0 && Number.isFinite(treadM))) return refuses;
  const halfM = widthM / 2;
  const solids: ContactBox[] = [], points: Vec3[] = [frame.o];
  const datumM = ground.frame.originM[2] + frame.o[2];
  let supportM = 0;
  for (let i = 0; i <= Math.floor(runM / treadM); i++) {
    const yM = -(i + 1) * treadM, levelM = -i * stepRiseM;
    const levelsM = [];
    for (const xM of [-halfM, 0, halfM]) {
      const [x, y] = place(frame, xM, yM, 0);
      const sampled = ground.heightAt(...plotPoint(ground.frame, x, y));
      if (!sampled.ok) return sampled;
      levelsM.push(sampled.value - datumM);
    }
    const lowM = Math.min(...levelsM), highM = Math.max(...levelsM);
    if (highM - levelM > stepRiseM) return refuses;
    if (levelM - lowM <= stepRiseM) {
      if (i) points.push(place(frame, 0, yM, levelsM[1]!));
      return succeeded({ solids, points: points.reverse() });
    }
    if (-yM > runM) return refuses;
    const nextM = levelM - stepRiseM;
    solids.push(roomBox(frame, 'entrance steps', [-halfM, yM, halfM, yM + treadM],
      Math.min(supportM, lowM, nextM - stepRiseM), nextM));
    supportM = lowM;
    points.push(place(frame, 0, yM + treadM / 2, nextM));
  }
  return refuses;
}
