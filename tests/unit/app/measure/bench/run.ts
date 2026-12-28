import { DRIVERS } from './drivers';
import { bytesPerFrame } from './measure';
import { PLANTED } from './proof/planted';

const which = process.argv[2] === 'planted' ? PLANTED : DRIVERS, out: Record<string, number> = {};
for (const [name, setUp] of Object.entries(which)) out[name] = bytesPerFrame(await setUp());
process.stdout.write('\nHEAP ' + JSON.stringify(out) + '\n');
