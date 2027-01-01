import { byName, childOf } from '../../core/random/chain';
import type { Body, StarSystem } from './record';

export const ownSeed = (s: Pick<StarSystem, 'spec'>, b: Pick<Body, 'id' | 'seed'>): number => b.seed ?? byName(s.spec.seed, 'body', b.id);
export const faceSeed = (s: Pick<StarSystem, 'spec'>, b: Pick<Body, 'id'>): number => (s.spec.seed ^ Math.imul(b.id.charCodeAt(0), 0x9e3779b1)) >>> 0;
export const worldSeed = (s: Pick<StarSystem, 'spec'>, b: Pick<Body, 'id' | 'seed'>): number => childOf(ownSeed(s, b), 'world');
