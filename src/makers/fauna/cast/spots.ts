import type { Bred } from './index';
export const SPOTS: Readonly<Record<string, Bred>> = {
  'vesper-tank': { world: 'vesper', seed: 1, scene: { life: 'tank', at: 2 } },
  'lyre-grazer': { world: 'lyre', seed: 1, scene: { life: 'grazer', fam: 1, at: 2 } },
  'sel-grazer': { world: 'sel', seed: 1, scene: { life: 'grazer', at: 2, hair: 300 } },
};
