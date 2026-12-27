/**
 * What lives on a world, and whether peoples are there, told from a system's record alone: nothing is grown and no map is made, so that the search can ask thousands of stars. No law stands here. Each answer asks the very check by which
 * its maker decides whether to grow, so that the two cannot disagree; what no maker shows on generated worlds yet is not said. One-of-a-kind finds are not told either: they are there to be found.
 */
import { landNameOf } from '../../makers/alien/wild/claim';
import type { LandName } from '../../makers/alien/wild/needs';
import { roundsOf, type Round } from '../../makers/craft/round';
import { hasPlants, livingPlanet, plantsOn } from '../../kinds/planet/living/of-body';
import { withLife, type Common, type Kind } from '../common';
import type { Body, StarSystem } from '../systems/record';

/** Ordinary life follows from the world; the other two are settings of the universe (common.ts). */
export type Group = 'ordinary' | Kind;
/** Every word there is for it, in the order a list shows them, with who can have it. `answered`: the groups for which a maker shows it on generated worlds today. A maker that joins adds its group here and its answer below. */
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
/** The words found on a world, by group; a group without any is left out. `land`: which of the alien lands its imagined life is (makers/alien/wild/needs.ts), for finer words than these. `may`: groups or words of which only the world's slow map can be sure. */
export type Life = { readonly [G in Group]?: readonly LifeWord[] } & { readonly land?: LandName; readonly may?: readonly (LifeWord | 'imagined')[] };
export const GROUPS: readonly Group[] = ['ordinary', 'imagined', 'peoples'];

/** The setting that must be raised before a word can be found at all in this universe; null where nothing stands in its way. */
export function needs(word: LifeWord, how: Common): Kind | null {
  const of: readonly Group[] = LIFE_WORDS[word].answered; if (!of.length || of.some(g => g === 'ordinary' || how[g] > 0)) return null;
  return of[0] as Kind;
}

/** The system whose bodies say what they carry, one for as long as the settings stay. */
const carrying = new WeakMap<StarSystem, { imagined: number; peoples: number; s: StarSystem }>();
function carriers(s: StarSystem, how: Common): StarSystem {
  let c = carrying.get(s); if (!c || c.imagined !== how.imagined || c.peoples !== how.peoples) carrying.set(s, c = { imagined: how.imagined, peoples: how.peoples, s: withLife(s, how) }); return c.s;
}
/** The stations and ships that go round a body. */
export function craftOn(s: StarSystem, b: Body, how: Common): readonly Round[] { if (!(how.peoples > 0)) return []; const own = carriers(s, how); return roundsOf(own, own.bodies.find(x => x.id === b.id) ?? b); }
/** What a visitor finds on a body of a system of this universe, or null. `s` and `b` as the maker of systems gives them. */
export function lifeOn(s: StarSystem, b: Body, how: Common): Life | null {
  const own = carriers(s, how), at = own === s ? b : own.bodies.find(x => x.id === b.id) ?? b, out: { -readonly [G in Group]?: LifeWord[] } & { land?: LandName; may?: (LifeWord | 'imagined')[] } = {};
  if (at.make === 'sea') {
    const p = livingPlanet(own, at);
    if (hasPlants(p)) {
      const { green, woods } = plantsOn(p), may: (LifeWord | 'imagined')[] = [];
      if (green) { out.ordinary = ['plants', ...woods ? ['forests' as const] : []]; if (green === 'may') may.push('plants'); if (woods === 'may') may.push('forests'); }
      // Alien lands stand on ground where things grow at all (kinds/alien-wild `wildOn`).
      const land = landNameOf(p.imagined, p, p.past?.star ?? 5772); if (land) { out.imagined = [land === 'fungus' ? 'fungi' : 'plants']; out.land = land; may.push('imagined'); }
      if (may.length) out.may = may;
    }
  }
  if (how.peoples > 0) { const r = craftOn(s, b, how), there: LifeWord[] = []; if (r.some(x => x.kind === 'space-station')) there.push('stations'); if (r.some(x => x.kind === 'space-ship')) there.push('ships'); if (there.length) out.peoples = there; }
  return out.ordinary || out.imagined || out.peoples ? out : null;
}
