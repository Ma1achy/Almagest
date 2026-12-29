/** A tree or bush as living-ground describes it: how it grows (../grow.ts), with the bark of its kind. */
import type { Species } from '../grow';
import type { ShootSpec } from '../leaf';
import type { BarkSpec } from './bark';

/** What the ends of shoots bear: cones, flowers, catkins, spines. */
export interface Tip { kind: 'cone' | 'blossom' | 'catkin' | 'thorn' | 'acorn' | 'berry' | 'umbel' | 'rose' | 'posy' | 'flame' | 'plume' | 'spike'; share: number; size: number }
export type TreeShoot = ShootSpec & { extra?: Tip };
export type TreeSpecies = Omit<Species, 'bark' | 'shoot'> & { bark: BarkSpec; shoot: TreeShoot };
