import { reviveGas } from '../engine/volume/revive';
import { browserShelf } from '../engine/shelf';
import { gasLayerInputs } from '../engine/volume/gas-inputs';
import { MAX_SYSTEMS } from '../engine/volume/scene';
import { startCatalogue } from '../makers/galaxy/catalogue-work';
import { findScenario } from '../makers/galaxy/presets';
import { ensureParamDefaults } from '../session/defaults';
import { INITIAL_SCENARIO } from '../engine/config/initial-scenario';
import { recordBuild } from '../core/build';

startCatalogue(scenario => ensureParamDefaults(structuredClone(findScenario(scenario ?? INITIAL_SCENARIO).params)),
  recordBuild(), browserShelf(), data => {
    const galaxies = data.galaxies ?? [{ ctx: data.structureCtx }];
    const gasLayers = galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS).map(g => gasLayerInputs(g.ctx));
    Object.assign(data, { gasLayers });
  }, reviveGas);
