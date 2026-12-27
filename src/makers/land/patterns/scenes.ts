import type { Land } from './render.ts';
import { CLOSE } from './lands/close.ts';
import { SPRINGS } from './lands/springs.ts';
import { SPRINGS2 } from './lands/hydrothermal.ts';
import { DRY } from './lands/dry.ts';
import { WET } from './lands/wet.ts';
import { WORLDS } from './lands/worlds.ts';
import { COUNTRY } from './lands/country.ts';
export interface Entry<M = any> { maps?: () => M; make(m: M): Land }
export const LANDS: Record<string, Entry> = { ...CLOSE, ...SPRINGS, ...SPRINGS2, ...DRY, ...WET, ...WORLDS, ...COUNTRY };
