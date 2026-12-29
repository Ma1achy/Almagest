// Writes the Milky Way scene's remnants and wind bubbles as JSON: npx vite-node tools/variety/population.ts OUT.json
import { writeFileSync } from 'node:fs';
import { generateGalaxyScene } from '../../src/makers/galaxy/procedural';
import { findScenario } from '../../src/makers/galaxy/presets';
writeFileSync(process.argv[2]!, JSON.stringify(generateGalaxyScene(findScenario('milky_way')!.params).structureCtx.remnants));
