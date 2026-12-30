import { failed, succeeded } from '../../core/result';
import type { Answer, Spot } from './faces';
import type { BodyCandidate, FindMatch } from './find';
import { placeKey, placeParts } from './place-key';
import { tileSpot } from './tile-spot';

type GroundReading = Answer<Omit<FindMatch, 'address' | 'atPc' | 'size'> | undefined>;

export async function firstGroundMatch(
  { body, address, atPc }: Pick<BodyCandidate, 'address' | 'atPc'> & { body: Pick<BodyCandidate['body'], 'radius'> },
  inspect: (spot: Spot) => GroundReading | Promise<GroundReading>,
): Promise<Answer<readonly FindMatch[]>> {
  const parts = placeParts(address);
  if (!parts.ok) return failed({ kind: 'nothing-there', address, what: 'world address' });
  for (let face = 0; face < 6; face++) {
    const ground = { face, level: 0, i: 0, j: 0 };
    const spot = tileSpot(ground, body.radius);
    if (!spot.ok) return spot;
    const read = await inspect(spot.value);
    if (!read.ok) return read;
    if (read.value) return succeeded([{ ...read.value, address: placeKey({ ...parts.value, ground }), atPc, size: 'ground' }]);
  }
  return succeeded([]);
}
