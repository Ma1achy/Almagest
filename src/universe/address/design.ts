import type { Common } from '../common';

export const designKey = (address: string) => 'galaxy-design.' + address;
export const chosenDesign = (how: Common, address: string): number | undefined => how.systems?.[designKey(address)];
