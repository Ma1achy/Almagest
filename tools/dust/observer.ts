import { solarCamera } from './dust-metrics';
import { PRESETS } from '../../src/makers/galaxy/galaxy-presets';
import { USE_GAS_FIELD } from '../../src/makers/galaxy/physics/galaxy-model';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';

const scale = galaxyScale(PRESETS.spiral);
console.log(JSON.stringify({ enabled: USE_GAS_FIELD, camera: solarCamera(scale) }));
