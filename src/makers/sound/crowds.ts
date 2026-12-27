import type { Crowd, Member } from './far-sum';
import type { SoundRecord } from './records/form';

export const CROWDS = ['wood', 'shore', 'herd', 'town'] as const;
export type CrowdName = typeof CROWDS[number];

export function crowdOf(name: CrowdName, many: number, records: ReadonlyMap<string, SoundRecord>): Crowd {
  const some = (id: string, share: number, causes?: Member['causes']): Member => ({ record: records.get(id)!, count: Math.ceil(many * share), causes });
  switch (name) {
    case 'wood': return { id: 'far-wood', swellS: 4.5, swellDepth: 0.12, members: [some('wind-leaves', 0.6), some('wind-needles', 0.4)] };
    case 'shore': return { id: 'far-shore', swellS: 6, swellDepth: 0.14, members: [some('surf', 1)] };
    case 'herd': return { id: 'far-herd', swellS: 3.2, swellDepth: 0.1, members: [some('footstep', 1, { weightKg: 180, strideS: 0.65 }), some('animal-call', 0.35, { bodyKg: 180 })] };
    case 'town': return { id: 'far-town', swellS: 5, swellDepth: 0.08, members: [some('footstep', 0.5, { weightKg: 70 }), some('animal-call', 0.35, { bodyKg: 70 }), some('fire', 0.15, { powerKw: 40 })] };
  }
}
