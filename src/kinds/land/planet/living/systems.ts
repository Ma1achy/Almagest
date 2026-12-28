import { SKY_NAMES } from '../../../../engine/render/worlds/light/skies';

export const SYSTEM_LIST = [
  { id: 'two-suns', name: 'Two suns' },
  { id: 'wet-world', name: 'Wet world', world: 'wet' }, { id: 'dry-world', name: 'Dry world', world: 'dry' },
  { id: 'thick-world', name: 'Thick air', world: 'thick' }, { id: 'giant-world', name: 'Ringed giant', world: 'giant' },
  ...(Object.keys(SKY_NAMES) as (keyof typeof SKY_NAMES)[]).map(sky => ({ id: sky, name: SKY_NAMES[sky], sky })),
] as const;
