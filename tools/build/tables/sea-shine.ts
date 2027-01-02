import { writeFileSync } from 'node:fs';
import { makeInterfaceTable } from '../../../src/makers/land/climate/solve/sea-shine';

writeFileSync(new URL('../../../src/makers/land/climate/solve/sea-shine.json', import.meta.url),
  JSON.stringify({ packed: Buffer.from(makeInterfaceTable().buffer).toString('base64') }) + '\n');
