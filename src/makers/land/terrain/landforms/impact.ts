import type { Vector3 } from '../../../../core/math/vec';
import type { CraterGround } from '../craters-stamp';
import { ageOf, type Crater } from '../craters-law';
import type { HeightForm } from './gives';

type Stamp<G> = (crater: Crater, distanceM: number, offsetM: Vector3, cellM: number, ground: G, exposure: number) => void;

export function impactTrace<G extends CraterGround>(stamp: Stamp<G>) {
  const parts: { crater: Crater; heightChangeM: number }[] = [];
  return {
    stamp(...args: Parameters<Stamp<G>>) {
      const [crater, , , , ground] = args;
      const beforeM = ground.h;
      stamp(...args);
      const heightChangeM = ground.h - beforeM;
      if (heightChangeM !== 0) parts.push({ crater, heightChangeM });
    },
    forms(): HeightForm[] {
      return parts.map(({ crater, heightChangeM }) => {
        const ageGyr = ageOf(crater.n1), widthM = 2 * crater.R;
        return {
          id: 'impact crater', seed: crater.id,
          why: `${widthM} m impact crater formed ${ageGyr} billion years ago`,
          parts: [{ name: 'impact and wear', heightChangeM, widthM, retainedShare: crater.left, ageGyr }],
        };
      });
    },
  };
}
