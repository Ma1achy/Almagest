import { writeFileSync } from 'node:fs';
import { makeGalaxyPopulation } from '../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { findScenario } from '../../../src/makers/cosmos/galaxy/presets';
writeFileSync(process.argv[2]!, JSON.stringify(makeGalaxyPopulation(findScenario('milky_way')!.params).structureCtx.remnants));
