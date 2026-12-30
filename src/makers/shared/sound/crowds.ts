import { broken } from '../../../core/result';
import type { Crowd, Member } from './far-sum';
import type { SoundRecord } from './records/form';

interface Contribution { readonly sound: string; readonly share: number; readonly causes?: Member['causes'] }
interface CrowdRecipe { readonly swellS: number; readonly swellDepth: number; readonly members: readonly Contribution[] }

// source: PRIOR: proportions and durations of collective activity. A member may contribute more than one sound.
const recipes = {
  wood: { swellS: 4.5, swellDepth: 0.12, members: [
    { sound: 'wind-leaves', share: 0.6 }, { sound: 'wind-needles', share: 0.4 },
  ] },
  shore: { swellS: 6, swellDepth: 0.14, members: [{ sound: 'surf', share: 1 }] },
  herd: { swellS: 3.2, swellDepth: 0.1, members: [
    { sound: 'footstep', share: 1, causes: { weightKg: 180, strideS: 0.65 } },
    { sound: 'animal-call', share: 0.35, causes: { bodyKg: 180 } },
  ] },
  town: { swellS: 5, swellDepth: 0.08, members: [
    { sound: 'footstep', share: 0.5, causes: { weightKg: 70 } },
    { sound: 'animal-call', share: 0.35, causes: { bodyKg: 70 } },
    { sound: 'fire', share: 0.15, causes: { powerKw: 40 } },
  ] },
} as const satisfies Record<string, CrowdRecipe>;

export type CrowdName = keyof typeof recipes;
export const CROWDS = Object.keys(recipes) as CrowdName[];

export function crowdOf(name: CrowdName, many: number, records: ReadonlyMap<string, SoundRecord>): Crowd {
  const recipe: CrowdRecipe = recipes[name], members: Member[] = [];
  let total = 0;
  for (const { sound, share, causes } of recipe.members) {
    const before = Math.round(total);
    total += many * share;
    const count = Math.round(total) - before;
    const record = records.get(sound) ?? broken(`The sound catalogue must include ${sound} for ${name}`);
    if (count > 0) members.push({ record, count, causes });
  }
  return { id: `far-${name}`, swellS: recipe.swellS, swellDepth: recipe.swellDepth, members };
}
