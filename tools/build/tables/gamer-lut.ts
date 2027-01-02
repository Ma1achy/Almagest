import { readFileSync, writeFileSync } from 'node:fs';
import { GAMER_BANDS, GAMER_DEFAULTS, GAMER_LANES, gamerBandOf, gamerMeanKey, gamerTable } from '../../../src/makers/cosmos/galaxy/physics/dust/gamer';
import { digest, gamerFormula, gamerLutR16, GAMER_LUT_ASSET_PARAMS } from '../../../src/makers/cosmos/galaxy/physics/dust/gamer/lut';
const bands = [GAMER_DEFAULTS, GAMER_LANES].flatMap(g => Array.from({ length: GAMER_BANDS }, (_, b) => ({ g: gamerBandOf(g, b), b })));
const means = { of: bands.map(({ g }) => gamerMeanKey(g, GAMER_LUT_ASSET_PARAMS.ratio)), mean: bands.map(({ g, b }) => gamerTable(g, GAMER_LUT_ASSET_PARAMS.ratio, b).measured()) };
writeFileSync(new URL('../../../src/makers/cosmos/galaxy/physics/data/gamer/mean.json', import.meta.url), JSON.stringify(means) + '\n');
const table = new Uint8Array(gamerLutR16().buffer);
writeFileSync(new URL('../../../src/makers/cosmos/galaxy/physics/data/gamer/lut.json', import.meta.url), JSON.stringify({ ...GAMER_LUT_ASSET_PARAMS, formula: gamerFormula(), table: digest(table), packed: Buffer.from(table).toString('base64') }, null, 1) + '\n');
// source: cloud/galaxy-real 129a8dc23 gamer-lut-lanes.r16f, kept as that branch baked it; only the word for its formula is written here
const lanes = new URL('../../../src/makers/cosmos/galaxy/physics/data/gamer/lanes.json', import.meta.url);
writeFileSync(lanes, JSON.stringify({ ...JSON.parse(readFileSync(lanes, 'utf8')), formula: gamerFormula(GAMER_LANES) }, null, 1) + '\n');
console.log('wrote the packed GAMER table for', JSON.stringify(GAMER_LUT_ASSET_PARAMS));
