// Writes the table the page carries from the whole one: node_modules/.bin/vite-node tools/gas/pack-table.ts
// To make the whole one again, give its driver the place: vite-node tools/gas/roberts-table.ts tools/gas/roberts-table.json
// (the table holds a hash of that driver, so its own older default is left as it was).
import { readFileSync, writeFileSync } from 'node:fs';
import { pack } from '../../src/makers/galaxy/physics/gas/flow/arm-table';

const { axes, rows } = JSON.parse(readFileSync('tools/gas/roberts-table.json', 'utf8')) as { axes: number[][]; rows: number[][] };
writeFileSync('src/makers/galaxy/physics/gas/data/roberts-table.txt', pack(axes, rows) + '\n');
