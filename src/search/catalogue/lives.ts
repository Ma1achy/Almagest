import { landNameOf } from '../../makers/life/alien/vegetation/claim';
import type { LandName } from '../../makers/life/alien/vegetation/needs';
import { landPlantEra } from '../../makers/life/flora/sites/era';
import { roundsOf, type Round } from '../../makers/built/craft/round';
import { drawnLiving, livingPlanet, plantsOn } from '../../makers/land/planet-sites/living/of-body';
import { landOf } from '../../makers/land/planet-sites/living/record';
import { withLife, type Common, type Kind } from '../../universe/common';
import type { Body, StarSystem } from '../../universe/systems/record';

export type Group = 'ordinary' | Kind;
export const LIFE_WORDS = {
  plants: { label: 'Plants', of: ['ordinary', 'imagined'], answered: ['ordinary', 'imagined'] },
  fungi: { label: 'Giant fungi', of: ['imagined'], answered: ['imagined'] },
  forests: { label: 'Forests', of: ['ordinary', 'imagined'], answered: ['ordinary'] },
  animals: { label: 'Animals', of: ['ordinary', 'imagined'], answered: [] },
  sea: { label: 'Sea life', of: ['ordinary', 'imagined'], answered: [] },
  sky: { label: 'Life in the air', of: ['imagined'], answered: [] },
  mats: { label: 'Mats', of: ['ordinary', 'imagined'], answered: [] },
  star: { label: 'Star life', of: ['imagined'], answered: [] },
  rock: { label: 'Rock life', of: ['imagined'], answered: [] },
  stations: { label: 'Stations', of: ['peoples'], answered: ['peoples'] },
  ships: { label: 'Ships', of: ['peoples'], answered: ['peoples'] },
  cities: { label: 'Cities', of: ['peoples'], answered: [] },
  ruins: { label: 'Ruins', of: ['peoples'], answered: [] },
  works: { label: 'Great works', of: ['peoples'], answered: [] },
} as const satisfies Record<string, { label: string; of: readonly Group[]; answered: readonly Group[] }>;
export type LifeWord = keyof typeof LIFE_WORDS;
export const LIFE_KEYS = Object.keys(LIFE_WORDS) as LifeWord[];
export type Life = { readonly [G in Group]?: readonly LifeWord[] } & { readonly land?: LandName; readonly may?: readonly (LifeWord | 'imagined')[] };
export const GROUPS: readonly Group[] = ['ordinary', 'imagined', 'peoples'];

export function needs(word: LifeWord, how: Common): Kind | null {
  const of: readonly Group[] = LIFE_WORDS[word].answered; if (!of.length || of.some(g => g === 'ordinary' || how[g] > 0)) return null;
  return of[0] as Kind;
}

const carrying = new WeakMap<StarSystem, { imagined: number; peoples: number; s: StarSystem }>();
function carriers(s: StarSystem, how: Common): StarSystem {
  let c = carrying.get(s); if (!c || c.imagined !== how.imagined || c.peoples !== how.peoples) carrying.set(s, c = { imagined: how.imagined, peoples: how.peoples, s: withLife(s, how) }); return c.s;
}
export function craftOn(s: StarSystem, b: Body, how: Common): readonly Round[] { if (!(how.peoples > 0)) return []; const own = carriers(s, how); return roundsOf(own, own.bodies.find(x => x.id === b.id) ?? b); }
export function lifeOn(s: StarSystem, b: Body, how: Common): Life | null {
  const own = carriers(s, how), at = own === s ? b : own.bodies.find(x => x.id === b.id) ?? b, out: { -readonly [G in Group]?: LifeWord[] } & { land?: LandName; may?: (LifeWord | 'imagined')[] } = {};
  if (at.make === 'sea' || at.make === 'rock' && at.carries?.imagined !== undefined) {
    const p = livingPlanet(own, at), may: (LifeWord | 'imagined')[] = [];
    if (at.make === 'sea' && landPlantEra(p)) {
      const { green, woods } = plantsOn(p);
      if (green) {
        out.ordinary = ['plants', ...woods ? ['forests' as const] : []];
        if (green === 'may') may.push('plants');
        if (woods === 'may') may.push('forests');
      }
    }
    if (p.imagined !== undefined && drawnLiving(at, p) && landOf(p)?.planet) {
      const land = landNameOf(p.imagined, p, p.past?.star ?? 5772);
      if (land) {
        out.imagined = [land === 'fungus' ? 'fungi' : 'plants'];
        out.land = land;
        may.push('imagined');
      }
    }
    if (may.length) out.may = may;
  }
  if (how.peoples > 0) { const r = craftOn(s, b, how), there: LifeWord[] = []; if (r.some(x => x.kind === 'space-station')) there.push('stations'); if (r.some(x => x.kind === 'space-ship')) there.push('ships'); if (there.length) out.peoples = there; }
  return out.ordinary || out.imagined || out.peoples ? out : null;
}
