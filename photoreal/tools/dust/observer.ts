import { solarCamera } from '../../src/photometric/dust-metrics';
import { PRESETS } from '../../src/photometric/generated/config';
import { USE_GAS_FIELD } from '../../src/photometric/physics/galaxy-model';
import { galaxyScale } from '../../src/photometric/scene/units';

const scale = galaxyScale(PRESETS.spiral);
console.log(JSON.stringify({ enabled: USE_GAS_FIELD, camera: solarCamera(scale) }));
