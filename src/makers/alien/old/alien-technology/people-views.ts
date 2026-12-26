// @ts-nocheck
// The old makers' own text (cloud/alien-technology 94dbad229, photoreal/tools/objects/other-peoples/views.ts): only where it imports from is changed, and what a line of its own says. Do not edit; ask it from outside.
// Pictures. VIEWS[name](options) gives a scene and a camera; run.ts draws it. Scenes live in scenes-*.ts and join this list.
import { Scene, UNIT, type V3 } from '../living-ground/kit.ts';
export interface View { scene: Scene; view: Record<string, number | number[]>; develop?: Record<string, string | number> }
export type Opt = Record<string, string>;
export const VIEWS: Record<string, (o: Opt) => View> = {}, num = (o: Opt, k: string, d: number): number => o[k] === undefined ? d : +o[k]!;
