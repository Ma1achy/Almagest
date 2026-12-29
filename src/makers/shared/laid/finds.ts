import { byName, draw } from '../../../core/random/chain';
import { placeParts } from '../../../universe/address/place-key';
import type { Laid } from './gives';

const SPARSE_RATE = 1e-4;
const FIND_KINDS = ['standing-stone', 'dry-boat', 'slow-stones', 'long-table', 'fallen-wood', 'low-wall'] as const;

export function hiddenFindAt(seed: number, address: string): Laid | undefined {
  const parsed = placeParts(address);
  if (!parsed.ok || !parsed.value.star || !parsed.value.body) return undefined;
  const key = byName(seed, 'place', `laid.find:${address}`);
  if (draw(key, 'laid.find.present') >= SPARSE_RATE) return undefined;
  const pick = FIND_KINDS[Math.floor(draw(key, 'laid.find.kind') * FIND_KINDS.length)]!;
  return {
    source: 'seeded-find',
    layer: 'find',
    author: 'owner',
    hidden: true,
    replaces: ['local-spot'],
    leavesToSeed: ['world', 'climate', 'sky'],
    numbers: { kindIndex: FIND_KINDS.indexOf(pick), seed: key >>> 0 },
  };
}
