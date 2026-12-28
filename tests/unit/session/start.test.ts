import { valueOf } from '../names/value';
import { expect, it } from 'vitest';
import { openAddress } from '../../../src/session/workers/address';
import { webCentreMpc, webRadiusMpc } from '../../../src/session/flight/web';
import { addressRow, keyOf } from '../../../src/universe/catalogue/index';

it('begins in a galaxy of its own in every universe', async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { opened: { address, frames: { scene } }, near } = valueOf(await openAddress({ at: null, seed })), found: string[] = [];
    for (let i = 0; i < near.rows.count; i++) found.push(keyOf(addressRow(near.rows, i)));
    expect(found, 'seed ' + seed).toContain(address);
    expect(Math.hypot(...scene.cell.map((x, i) => x - webCentreMpc[i]!)), 'seed ' + seed).toBeLessThan(webRadiusMpc);
    await new Promise(done => setImmediate(done));
  }
}, 600000);
