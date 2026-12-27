/** The yard and the hall of the Ossar: the houses of their town (src/makers/flora/forest/elsewhere.ts). */
import type { LaidMaker, LaidScene } from '../../craft/laid/scene';
import { CAST_PLACES, grown } from '../../flora/forest/elsewhere';
import { townCode } from '../../flora/forest/town';
import { laidScene } from '../maker';
import type { Scene } from '../living-ground/kit.ts';

export const OSSAR = ['ossar-town', 'ossar-hall'] as const;
export type OssarView = typeof OSSAR[number];
const made = new Map<OssarView, Scene>();
export function ossarHouses(v: OssarView): Scene { let s = made.get(v); if (!s) made.set(v, s = townCode().houses(grown(22).t, CAST_PLACES[v]!().seen!.eye)); return s; }
export const ossarScene = (v: OssarView): LaidScene => laidScene(ossarHouses(v));
export const ossarMaker: LaidMaker<{ ossar: OssarView }> = { version: 'ossar-1', scene: a => ossarScene(a.ossar) };
