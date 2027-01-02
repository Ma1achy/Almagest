import { byName, childOf } from '../../../../core/random/chain';

export const complexAddress = (galaxy: string, c: { readonly slot: number; readonly generation: number }) => `${galaxy}/complex/${c.slot}.${c.generation}`;

export const nebulaSeed = (seed: number, slot: number, generation: number, tail: string) =>
  byName(childOf(seed, 'place', slot), 'part', `${generation}/${tail}`);

export const CLOUD_TAIL = 'cloud', HOLE_TAIL = 'bubble/all';
export const windParent = (massMsun: number) => `wolf-rayet/${Math.round(massMsun * 1e6)}`;
export const windTail = (massMsun: number) => `bubble/${windParent(massMsun)}`;
export const blastTail = (massMsun: number) => `supernova/${Math.round(massMsun * 1e6)}`;
