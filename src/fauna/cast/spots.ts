import type { Bred } from './cast';
/** The three animals that the creature generator was finished on, each in its place with its kin (creature-generator-images/finals), by the words of the generator's `scene`. */
export const SPOTS: Readonly<Record<string, Bred>> = {
  'vesper-tank': { world: 'vesper', seed: 1, scene: { life: 'tank', at: 2 } },
  /** The first as its clip had it: five seconds of its walk, `at` 0, with its two kin; what grows there stands still. */
  'vesper-tank walk': { world: 'vesper', seed: 1, scene: { life: 'tank', at: 0 }, film: 5 },
  'lyre-grazer': { world: 'lyre', seed: 1, scene: { life: 'grazer', fam: 1, at: 2 } },
  'sel-grazer': { world: 'sel', seed: 1, scene: { life: 'grazer', at: 2, hair: 300 } },
};
