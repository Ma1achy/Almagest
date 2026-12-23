// Bakes the GAMER filter LUT (physics/dust/gamer.ts gamerLut) for the
// calibrated parameters into a static r16float asset.
// usage: vite-node tools/gamer-lut.ts   (rerun whenever GAMER_DEFAULTS change)
import { writeFileSync } from 'node:fs';
import { gamerFormula, gamerLutR16, GAMER_LUT_ASSET_PARAMS } from '../src/photometric/physics/dust/gamer-lut';
writeFileSync(new URL('../src/photometric/physics/data/gamer-lut.r16f', import.meta.url), Buffer.from(gamerLutR16().buffer));
writeFileSync(new URL('../src/photometric/physics/data/gamer-lut.json', import.meta.url), JSON.stringify({ ...GAMER_LUT_ASSET_PARAMS, formula: gamerFormula() }, null, 1) + '\n');
console.log('wrote gamer-lut.r16f for', JSON.stringify(GAMER_LUT_ASSET_PARAMS));
