import { PC_PER_KM } from '../../../../core/physics/frames/coordinates';
import { len, unit, type Vector3 } from '../../../../core/math/vec';
import { STELLAR_POINT_FLOATS as stride } from '../../../../makers/cosmos/galaxy/types';
import { compileBandLut } from '../../../../makers/cosmos/galaxy/spectrum/transport';
import { makeDefaultObs } from '../../camera/defaults';
import { starSky } from '../../light/lens/sky/points';
import { bandRadiance } from '../../light/planck-table';
import type { FrameLight } from './index';
import { Spectra } from './spectra';
import type { FlatScene } from '../scene';
import type { FlatView } from '../view';
import type { SurfaceRange } from '../../matter/surface/patches';

export class Starlight {
  private bands?: FrameLight['bands'];
  private table?: ReturnType<typeof compileBandLut>;

  collect({ spectra, spaces }: FlatScene, view: FlatView, light: FrameLight, exposure: number) {
    const { rows } = view;
    const ranges: SurfaceRange[] = [];
    const data = new Float32Array(spectra.count * 8), words = new Uint32Array(data.buffer);
    let count = 0;
    const put = (frame: number, n: ArrayLike<number>, distanceM: number, fluxNmgy: ArrayLike<number>) => {
      const at = count++ * 8;
      for (let c = 0; c < 3; c++) {
        data[at + c] = n[c]!;
        data[at + 4 + c] = fluxNmgy[c]! * exposure;
      }
      data[at + 3] = distanceM;
      words[at + 7] = frame;
    };
    const groups = new Map<number, { eye: Vector3; indices: number[] }>();
    const { floats } = spectra;
    for (let i = 0; i < spectra.count * spectra.stride; i += spectra.stride) {
      const mark = spectra.words[i]!, at = i + Spectra.position, frame = spectra.words[at + 3]!;
      let group = groups.get(frame);
      if (!group) {
        groups.set(frame, group = { eye: view.eye(frame), indices: [] });
      }
      if (mark !== 0xffffffff) {
        const range = ranges.at(-1);
        if (range && range.first + range.count === mark) range.count++;
        else ranges.push({ first: mark, count: 1 });
      }
      const temperatureK = floats[i + 2]!;
      if (!temperatureK) { group.indices.push(i); continue; }
      const delta = [0,1,2].map(k => floats[at+k]! + floats[at+4+k]! - group.eye[k]!) as Vector3;
      const distanceM = len(delta) * rows.floats[frame * rows.stride + 15]!;
      if (distanceM <= 0) continue;
      // source: projected solid angle of a stellar disc, pi (radius / distance)^2.
      const projectedSr = Math.PI * (floats[i+3]! / distanceM) ** 2;
      put(frame, unit(delta), distanceM, [0,1,2].map(c => projectedSr * bandRadiance(light.bands, c, temperatureK)));
    }
    for (const [frame, { eye, indices }] of groups) {
      if (!indices.length) continue;
      if (!this.table || this.bands !== light.bands) {
        this.bands = light.bands;
        const obs = light.observation ?? { ...makeDefaultObs(), surveyPreset: 'custom_lambda' as const,
          bandWavelengthsUm: light.bands.channels.map(channel => channel[0]![0]) as Vector3 };
        this.table = compileBandLut({ ...obs, distanceMpc: 1, redshiftZ: light.bands.z });
      }
      const records = new Float32Array(indices.length * stride), raw = new Uint32Array(records.buffer);
      indices.forEach((i, j) => raw.set(spectra.words.subarray(i+4, i+4+stride), j * stride));
      const unitPc = spaces[frame]!.frame.unitPc;
      const list = { records, count: indices.length, weight: (j: number) => floats[indices[j]! + 1]! };
      // source: starSky scales the light in the table by (reference distance / distance)^2.
      const sky = starSky([list], eye, this.table.lut, this.table.kExt, 1e6 / unitPc);
      for (let j = 0; j < sky.count * 8; j += 8) {
        const distanceM = sky.stars[j+3]! * unitPc * 1000 / PC_PER_KM;
        put(frame, sky.stars.subarray(j, j+3), distanceM, sky.stars.subarray(j+4, j+7));
      }
    }
    return { ranges, data: data.subarray(0, count * 8), count };
  }
}
