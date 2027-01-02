import { siteGridOnly } from '../../../../../makers/land/planet-sites/site-place';
import type { PageJob } from './work';
import { CELLS, texelM } from '../../../../../core/math/geometry/cube';
import { resolvesDistrict } from '../../../../../makers/land/terrain/landforms/erosion/deposits';
import { SIDE } from '../ground/under';

// source: the corners of a page stand 16 texels apart; by its texels a page of level 9 at the shore of seed 1 asked for 4,221 districts and took 12 s in Node, and its corners show none of their forms
export const cornersM = (radiusM: number, level: number) => texelM(radiusM, level) * CELLS / SIDE;
export const showsDistricts = (radiusM: number, level: number) => resolvesDistrict(cornersM(radiusM, level));

// source: OURS, it stands here so that whoever asks for a page does not load the maker of pages before the first picture
export const drawnWhole = ({ land, level }: PageJob) => !!land.made && level > 0 && !siteGridOnly(land);
