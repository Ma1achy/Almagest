import { describe, expect, it } from 'vitest';
import { column, type Layer } from '../../../../../../src/kinds/land/planet/giants/deep/shape';
import { columnsOf, deckShares, shreds, type Place } from '../../../../../../src/kinds/land/planet/giants/deep/cloud';
import { inside, type Tower } from '../../../../../../src/kinds/land/planet/giants/deep/towers';
import old from './volume.reference.json';
import { oldGrain } from './grain';

// The same decks, seed and places as the harness that ran the old Rust.
const DECKS: Layer[] = [
  { baseKm: 7.2, thickKm: 11.5, perKm: 1.37, mostPerKm: 5.77, vigour: 0.12, soft: 1.5 },
  { baseKm: -25, thickKm: 16.5, perKm: 1.67, mostPerKm: 7, vigour: 0.12, soft: 1 },
  { baseKm: -58.6, thickKm: 21.7, perKm: 1.2, mostPerKm: 13.4, vigour: 1, soft: 1 },
];
const SEED = 11, UNIT = 0.82;

describe('the carried cloud laws against the old Rust, on its own noise', () => {
  it('stands every column where it stood', () => {
    let worst = 0;
    for (const [x, y, k, a, cell, base, top, cover, blur, rain] of old.columns as number[][]) {
      const mine = column(DECKS[k!]!, k!, a!, oldGrain(SEED, x!, y!), { unit: UNIT, cellKm: cell! });
      for (const [now, was] of [[mine.base, base], [mine.top, top], [mine.cover, cover], [mine.blur, blur], [mine.rain, rain]]) worst = Math.max(worst, Math.abs(now! - was!));
    }
    console.log('columns, worst difference in km or share', worst);
    expect(worst).toBeLessThan(0.02);
  });

  it('holds the same towers', () => {
    const tower: Tower = { eastKm: 3, northKm: -4, radiusKm: 12, footKm: -61, topKm: 25, leanEast: 0.6, leanNorth: 0.1, spread: 0.9, salt: 1234 };
    let worst = 0;
    for (const [x, y, z, was] of old.inside as number[][]) worst = Math.max(worst, Math.abs(inside(tower, oldGrain(SEED, 0, 0), x!, y!, z!) - was!));
    console.log('towers, worst difference in radii', worst);
    expect(worst).toBeLessThan(0.02);
  });

  it('fills every voxel as the old block was filled, to a step of its byte', () => {
    let worst = 0, total = 0, many = 0;
    for (const block of old.blocks) {
      const place: Place = { decks: DECKS, amounts: block.amounts, grain: oldGrain(SEED, block.x, block.y), leanEast: 0.3, leanNorth: 0.05, storm: 0, stormDeck: 2, reach: { unit: UNIT, cellKm: block.cell } };
      const columns = columnsOf(place);
      for (const [z, half, ...bytes] of block.rows as number[][]) {
        const mine = deckShares(place, columns, z!, half!), adrift = shreds(place, z!);
        for (let d = 0; d < 3; d++) {
          const byte = 255 * Math.cbrt(Math.min(Math.max(mine[d]! + adrift[d]!, 0), 1)), off = Math.abs(byte - bytes[d]!);
          worst = Math.max(worst, off); total += off; many++;
        }
      }
    }
    console.log('voxels', many, 'worst', worst, 'mean', total / many, 'bytes of 255');
    expect(total / many).toBeLessThan(0.3);
    expect(worst).toBeLessThan(3);
  });

});
