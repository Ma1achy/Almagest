import { writeFileSync } from 'node:fs';
import { generateProceduralSplats } from '../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { findScenario } from '../../../src/makers/cosmos/galaxy/presets';
writeFileSync(process.argv[2]!, JSON.stringify(generateProceduralSplats(findScenario('milky_way')!.params).structureCtx.remnants));
