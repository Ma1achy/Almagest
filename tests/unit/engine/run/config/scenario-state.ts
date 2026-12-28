import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { DEFAULT_LOOK } from '../../../../../src/engine/render/camera/graph/looks';
import { installLook } from '../../../../../src/engine/render/camera/graph/observe';
import { INITIAL_SCENARIO } from '../../../../../src/engine/run/config/initial-scenario';
import { findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import type { ProceduralGalaxyParams } from '../../../../../src/makers/cosmos/galaxy/types';
import type { ObsState } from '../../../../../src/makers/cosmos/galaxy/obs';
import { ensureParamDefaults, makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';

export interface ScenarioState {
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
}

export function scenarioState(width: number, height: number, scenarioId: string = INITIAL_SCENARIO): ScenarioState {
  const scenario = findScenario(scenarioId);
  const obs = makeDefaultObs();
  installLook(obs, DEFAULT_LOOK);
  Object.assign(obs, scenario.obsPatch);
  return {
    params: ensureParamDefaults(structuredClone(scenario.params)),
    camera: {
      ...defaultCamera(width, height),
      inclDeg: scenario.camera.inclDeg,
      azDeg: scenario.camera.azDeg,
      paDeg: scenario.camera.paDeg,
      zoom: 0.68,
      ...structuredClone(scenario.camera.pose),
    },
    obs,
  };
}
