import { haPerMillionLsunR, NEBULA_LOG_AGE } from '../../makers/galaxy/spectrum/spectra';
import { StudyRows, STUDY_BLOCKS, STUDY_CHANNELS } from './rows';
import type { StudyBuild, V3 } from './types';

/** The study's rows. `colours`: for each band table, r, g, b of each channel at strength 1 (spectra.ts studyLight). */
/** `power` of a study: erg/s/pc^2 to the unit of nebularGroupLight and the object's own area (join.wgsl). */
export const studyPower = (s: StudyBuild): number => s.brightness / haPerMillionLsunR(NEBULA_LOG_AGE, 0) * s.pcPerUnit ** 2;
export function studyUniform(s: StudyBuild, colours: readonly Float32Array[], power = 1, axes: readonly V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * StudyRows.rows), row = (a: readonly number[]) => ({ x: a[0]!, y: a[1]!, z: a[2]! });
  StudyRows.writeSome({ frame: { steps: s.steps, reach: s.reach, seed: s.seed, power }, axisX: row(axes[0]!), axisY: row(axes[1]!), axisZ: row(axes[2]!) }, out);
  colours.slice(0, STUDY_BLOCKS).forEach((c, b) => s.channels.forEach((ch, i) => {
    for (let k = 0; k < 3; k++) out[StudyRows.float('colours') + 4 * (b * STUDY_CHANNELS + i) + k] = ch.strength * c[3 * i + k]!;
  }));
  out.set(s.own, StudyRows.float('own'));
  return out;
}
