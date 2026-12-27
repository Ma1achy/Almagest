// @ts-nocheck
// source: cloud/alien-technology 94dbad229 other-peoples/views.ts
import { Scene, UNIT, type Vector3 } from '../living-ground/kit.ts';
export interface View { scene: Scene; view: Record<string, number | number[]>; develop?: Record<string, string | number> }
export type Opt = Record<string, string>;
export const VIEWS: Record<string, (o: Opt) => View> = {}, num = (o: Opt, k: string, d: number): number => o[k] === undefined ? d : +o[k]!;
