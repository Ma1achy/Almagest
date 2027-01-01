import { succeeded } from '../../../core/result';
import { atPlace } from '../../run/fields/addressed';
import { answerWords } from '../../simulate/settlements/face-fault';
import type { OpenWorld, WorldHost } from '../level/open-world';
import { atBody, bodyFaceFault } from '../settlements/at-body';
import { LevelPassing, passing } from '../level/passing';
import { farmLevels } from './levels';
import { farmSurveys } from './survey';

export async function openFarmView(host: WorldHost): Promise<OpenWorld> {
  const face = await host.take('farmland');
  if (!face.ok) return bodyFaceFault(face.error);
  const faults = new Set<string>();
  const passes = new LevelPassing(() => host.wake());
  let showing = false;
  const mounted = atBody(host, face.value, async ({ address, moment, regions, abandonedYears }) => {
    const ground = await atPlace(host.take, 'ground', { address, moment });
    if (!ground.ok) return ground;
    return succeeded({ ground: ground.value, surveys: farmSurveys(regions), abandoned: abandonedYears !== null });
  }, (fields, body) => ({ ...fields, frame: body.own! }), ['farmland/region'], at => farmLevels(at,
    (address, fault) => faults.add(address + ' ' + answerWords(fault))));
  return {
    get roots() { return showing ? mounted.roots : []; },
    get late() { return showing ? mounted.late : []; },
    get faults() { return showing ? [...mounted.faults ?? [], ...faults] : []; },
    begin(request) {
      showing = request.debug.system === 'farmland/fields';
      faults.clear();
      mounted.begin?.(request);
    },
    levels: ask => showing ? passing(mounted.levels(ask), passes) : {},
  };
}
