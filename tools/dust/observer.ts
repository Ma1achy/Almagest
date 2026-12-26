import { solarCamera } from '../../src/makers/galaxy/dust-metrics';
import { PRESETS } from '../../src/engine/config';
import { USE_GAS_FIELD } from '../../src/makers/galaxy/physics/galaxy-model';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';

const scale = galaxyScale(PRESETS.spiral);
console.log(JSON.stringify({ enabled: USE_GAS_FIELD, camera: solarCamera(scale) }));
