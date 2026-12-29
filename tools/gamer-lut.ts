// Bakes the GAMER filter LUT (physics/dust/gamer.ts gamerLut) for the
// calibrated parameters into a static r16float asset.
// usage: vite-node tools/gamer-lut.ts   (rerun whenever GAMER_DEFAULTS or GAMER_LANES change)
import { writeFileSync } from 'node:fs';
import { GAMER_BANDS, GAMER_DEFAULTS, GAMER_LANES, gamerBandOf, type GamerParams, gamerMeanKey, gamerTable } from '../src/photometric/physics/dust/gamer';
import { digest, gamerFormula, gamerLutR16, GAMER_LUT_ASSET_PARAMS } from '../src/photometric/physics/dust/gamer-lut';
const meansOf = (p: GamerParams) => { const bands = Array.from({ length: GAMER_BANDS }, (_, b) => gamerBandOf(p, b)); return { of: bands.map(g => gamerMeanKey(g, GAMER_LUT_ASSET_PARAMS.ratio)), mean: bands.map((g, b) => gamerTable(g, GAMER_LUT_ASSET_PARAMS.ratio, b).measured()) }; };
// The means of the second noise too; its table came baked with cloud/galaxy-real (gamer-lut-lanes.r16f).
const means = { ...meansOf(GAMER_DEFAULTS), lanes: meansOf(GAMER_LANES) };
writeFileSync(new URL('../src/photometric/physics/data/gamer-mean.json', import.meta.url), JSON.stringify(means) + '\n');
const table = new Uint8Array(gamerLutR16().buffer);
writeFileSync(new URL('../src/photometric/physics/data/gamer-lut.r16f', import.meta.url), table);
writeFileSync(new URL('../src/photometric/physics/data/gamer-lut.json', import.meta.url), JSON.stringify({ ...GAMER_LUT_ASSET_PARAMS, formula: gamerFormula(), table: digest(table) }, null, 1) + '\n');
console.log('wrote gamer-lut.r16f for', JSON.stringify(GAMER_LUT_ASSET_PARAMS));
