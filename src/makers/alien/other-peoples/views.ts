// @ts-nocheck
// source: cloud/other-peoples f08aa4ddc other-peoples/views.ts
import { Scene, UNIT, type Vector3 } from '../living-ground/kit.ts';
export interface View { scene: Scene; view: Record<string, number | number[]>; develop?: Record<string, string | number>;   knock?: Vector3 }
export type Opt = Record<string, string>;
export const VIEWS: Record<string, (o: Opt) => View> = {}, num = (o: Opt, k: string, d: number): number => o[k] === undefined ? d : +o[k]!;
export const aged = <T extends { lots: { left: number }[]; year: number }>(t: T, o: Opt): T => { if (o.left) { const y = t.year; for (const l of t.lots) l.left = y; t.year = y + +o.left; } return t; };
