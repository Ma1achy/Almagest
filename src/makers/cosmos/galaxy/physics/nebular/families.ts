import * as det from '../../../../../core/math/det';
import { BoundedMap } from '../../../../../core/memory/cache';
import { scale } from '../../../../../core/math/vec';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { StarPlace } from '../../../../../universe/address';
import { seconds, YEAR_S, type Moment } from '../../../../../universe/time/clock';
import { placeOfCensus } from '../../laws/birth-place';
import { openGalaxyLaws, type GalaxyLaws } from '../../laws/face';
import { recordFromProceduralParams } from '../../laws/records';
import { mapPositionKpc, meetingElapsedMyr, sceneAtMyr } from '../../laws/structure/meetings';
import type { Vec3Kpc } from '../../laws/types';
import { newMapSample, type DeformationMap } from '../../scene/deformation';
import { inParsecs } from '../reading';

export interface Family {
  readonly part: number;
  readonly history: GalaxyLaws;
  readonly laws: GalaxyLaws;
  readonly moment: Moment;
  frontKpc(pointKpc: Vec3Kpc): Vec3Kpc;
  atPc(pointKpc: Vec3Kpc, role: 'star' | 'gas', seed: number): Vec3;
}

const opened = new WeakMap<GalaxyLaws, BoundedMap<Moment, readonly Family[]>>();
export function families(laws: GalaxyLaws, moment: Moment): readonly Family[] {
  let dates = opened.get(laws);
  if (!dates) opened.set(laws, dates = new BoundedMap(2));
  return dates.getOrMake(moment, () => familiesAt(laws, moment));
}
function familiesAt(laws: GalaxyLaws, moment: Moment): Family[] {
  const meeting = laws.meeting;
  const family = (source: GalaxyLaws, part: number, map: DeformationMap | null): Family => {
    const sample = newMapSample(), unit = source.structure.units.kpcPerUnit;
    const record = source.record;
    const referenceMoment = source.formation ? 0n : record.referenceMoment;
    const history = { ...source, record: { ...record, referenceMoment } };
    const stellarTimeMyr = (source.structure.params.stellarTimeMyr ?? 0) + seconds(moment - referenceMoment) / (1e6 * YEAR_S);
    const structure = { ...source.structure, params: { ...source.structure.params, stellarTimeMyr } };
    return {
      part, moment, history, laws: { ...source, structure, record: { ...record, referenceMoment: moment } },
      frontKpc: point => moment === referenceMoment ? point : placeOfCensus(history, scale(point, 1 / unit), moment),
      atPc(point, role, seed) {
        return inParsecs(map && meeting
          ? mapPositionKpc(map, meeting.kpcPerSceneUnit, scale(point, 1 / unit), false, role, seed, sample)
          : point);
      },
    };
  };
  if (!meeting) return [family(laws, 0, null)];
  const elapsed = meetingElapsedMyr(meeting.referenceMoment, moment, meeting.baseTimeMyr);
  return sceneAtMyr(meeting, elapsed).galaxies.map(({ spec, map }, part) => {
    const record = recordFromProceduralParams(spec.params, laws.record.address, moment);
    return family(openGalaxyLaws(record), part, map);
  });
}

// source: address/index.ts uses low ranks for field stars, companions and remnants, births/drifters.ts reserves 8192..9215.
export const CLUSTER_RANK = det.whole(2, 31);
export const clusterPlace = (part: number, slot: number, generation: number, cluster: number, rank: number): StarPlace =>
  [part + 1, slot, generation, cluster, CLUSTER_RANK + rank];
