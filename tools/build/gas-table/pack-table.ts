import { readFileSync, writeFileSync } from 'node:fs';
import { pack } from '../../../src/makers/galaxy/physics/gas/flow/arm-table';

const { axes, rows } = JSON.parse(readFileSync('tools/build/gas-table/roberts-table.json', 'utf8')) as { axes: number[][]; rows: number[][] };
writeFileSync('src/makers/galaxy/physics/gas/data/roberts-table.txt', pack(axes, rows) + '\n');
