import type { Hydrogen } from '../../../../core/physics/light/filters/cones';
import type { ObsState } from '../../../../makers/cosmos/galaxy/obs';
import { OLD_FILMS, type OldFilm, type OldFilmId } from '../../../run/config/films';
import { NEUTRAL_FILM } from '../../picture/camera';
import type { FilterRecipe } from './filter-recipe';
import type { White } from './white';

export interface Look {
  name: string;
  // source: daylight film balance at 5772 K, whole-spiral photographic balance at 5000 K
  white: White;
  atRest: boolean;
  hydrogen: Hydrogen;
  black: number;
  margin: number;
  key: number;
  stretch: readonly [number, number];
  contrast: number;
  shoulder: number;
  detail: number;
  edge: number;
  size: number;
  span: number;
  chroma: number;
  chromaLimit: number;
  rolloff: number;
  whiten: number;
  film?: OldFilm | OldFilmId;
  even?: true;
  // source: e0d9805e3 src/engine/camera/graph/looks.ts bench, straight light as the instrument hands it over, with nothing scattered
  lens?: false;
  sunlitStops: number;
  recipe?: FilterRecipe;
}

export const WORLD_LOOK = {name:'World', white:5772, atRest:true, hydrogen:5, black:0, margin:1, key:.18, stretch:[1,1],
  contrast:1, shoulder:3, detail:0, edge:.35, size:2.6, span:1.6, chroma:1, chromaLimit:.2, rolloff:.75, whiten:5, sunlitStops:0, film:'planet-surfaces', even:true} as const satisfies Look;

// source: auto-exposure-hist.wgsl KEEPS_DETAIL, the light of a white card in the sun lies 1.7 times over the unit of the meter
export const CARD_OVER_UNIT = 1.7;
export const PLAIN_LOOK = {...WORLD_LOOK, name:'Plain light', hydrogen:1, film:{ mix: OLD_FILMS['planet-surfaces'].mix, power: 0, card: 1/Math.PI, curve: { ...NEUTRAL_FILM, gain: 1/CARD_OVER_UNIT } }} as const satisfies Look;
export const isNeutral = (film: OldFilm | undefined) => !!film?.curve && 'latitude' in film.curve;

export const filmOf = (l: Look): OldFilm | undefined => typeof l.film === 'string' ? OLD_FILMS[l.film] : l.film;
export const looksOn = (o: ObsState): boolean => !!o.look && o.presentMode === 1 && !o.pressProcessing && !o.tonemapMode && (!o.filmDevice || o.filmDevice === 'telescope');
