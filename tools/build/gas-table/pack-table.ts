import { readFileSync, writeFileSync } from 'node:fs';
import { pack } from '../../../src/makers/cosmos/galaxy/physics/gas/flow/arms/table';

const { axes, rows } = JSON.parse(readFileSync('tools/build/gas-table/roberts-table.json', 'utf8')) as { axes: number[][]; rows: number[][] };
writeFileSync('src/makers/cosmos/galaxy/physics/gas/data/roberts-table.txt', pack(axes, rows) + '\n');
