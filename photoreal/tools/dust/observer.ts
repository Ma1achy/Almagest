import { solarCamera } from '../../src/photometric/dust-metrics';
import { PRESETS } from '../../src/photometric/generated/config';
import { galaxyInput, USE_GAS_FIELD } from '../../src/photometric/physics/galaxy-model';
import { GalaxyPotential } from '../../src/photometric/physics/potential';

const m = new GalaxyPotential(galaxyInput(PRESETS.spiral, true));
console.log(JSON.stringify({ enabled: USE_GAS_FIELD, camera: solarCamera(m.kpcPerUnit) }));
