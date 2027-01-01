import * as det from '../../../../../core/math/det';
import { broken } from '../../../../../core/result';
import type { PlaceConditions, PlaceWeb } from '../../../../../makers/life/biospheres';
import { sat, smooth } from '../../../../../makers/land/terrain/noise';
import type { CrowdForm, CrowdGroup } from '../form';

export const bell = (x: number, [at, wide]: readonly [number, number]): number => det.exp(-0.5 * det.whole(((x - at) / wide), 2));
export const rows = (text: string): string[][] => text.split('\n').filter(line => line && !line.startsWith('#') && !line.startsWith('name\t')).map(line => line.split('\t'));
export const pair = (word: string): [number, number] => {
  const [a, b] = word.split(':').map(Number);
  return a === undefined || b === undefined || !Number.isFinite(a + b) ? broken(`A niche row holds value:width, got ${word}`) : [a, b];
};

export const form = (id: string, name: string, group: CrowdGroup, over: Partial<CrowdForm>): CrowdForm => ({
  id: `ground:${group}:${id}`, name, group, medium: 'ground', motion: 'rooted', habit: 'evergreen', heightM: 0.1, widthM: 0.1, company: 1, patchM: 5, lifeYr: 5, fallenYr: 0, ...over,
});

export interface Floor { readonly face: PlaceConditions; readonly under: number; readonly yearPhase: number; readonly shore: boolean; readonly salty: number }

// source: PRIOR, spray and salt ground fade out within some 500 m of the sea
const SPRAY_M = 500;

export function floorOf(web: PlaceWeb, yearPhase: number): Floor | undefined {
  const face = web.place.dry;
  if (!face) return undefined;
  const { share, understoryLight } = web.cover;
  const under = face.lightShare > 0 ? share * understoryLight / face.lightShare + (1 - share) : 0;
  return { face, under: sat(under), yearPhase, shore: !!web.place.wet && web.place.landShare > 0, salty: web.place.waterWithinM < SPRAY_M ? smooth(SPRAY_M, 0, web.place.waterWithinM) : 0 };
}

