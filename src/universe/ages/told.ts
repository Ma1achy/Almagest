import { BoundedMap } from '../../core/memory/cache';
import { specKey, type Spec } from '../systems/record';
import type { SystemPast } from './system';

// source: ESTIMATE, the star that one goes to and those so near that their worlds are drawn as well
const MOST_TOLD = 16;
export const pastsTold = new BoundedMap<string, SystemPast>(MOST_TOLD);
export interface PastNote { readonly spec: Spec; readonly past: SystemPast }
export const takePast = ({ spec, past }: PastNote): void => { pastsTold.set(specKey(spec), past); };
