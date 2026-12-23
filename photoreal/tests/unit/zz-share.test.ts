import { it } from 'vitest';
import { measureShare } from '../../src/photometric/subsystems/near-groups';
it('m', () => { console.log(JSON.stringify(measureShare(400).map(r => r.map(v => +v.toFixed(4)))).replaceAll('0.', '.')); }, 600000);
