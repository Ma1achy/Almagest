import { capillaryRiseM } from '../../../../core/physics/matter/capillary';
import { PHASE_DENSITIES_KG_M3 } from '../../../../core/physics/matter/substances/tables/phase-density';
import type { MadeKind } from '../../../../makers/land/planet-sites/made/index';
import { PAINT_UM } from '../../../../makers/land/planet-sites/land/paint';
import { siteOf } from '../../../../makers/land/planet-sites/site-place';
import { recordedSite } from '../../../../makers/land/terrain/site';
import { dimensions, stubM } from '../../../../makers/life/flora/growth/grow';
import type { Place } from '../../../../makers/life/flora/grow';
import { sharedForms } from '../../../../makers/life/flora/sites/wood';
import { siteCell } from '../../../run/things/ground/made';
import type { Cell, PlaceContext } from '../../../run/things/kind';
import { placedSpecies, type FormKey } from './form';
import type { Standing } from './sown';
import { tallOf } from './height';

const SUNK_M = 0.1, HEIGHT_CELL_M = 0.5, GRAVITY_TENTHS = 10;
// source: USDA Wood Handbook, lumen radius of conifer tracheids; NIST, water near 350 K, the heat of the ground about a hot spring
const TRACHEID = { radiusM: 1e-5, tensionNM: 0.063, densityKgM3: PHASE_DENSITIES_KG_M3.waterAt350K };
// source: OURS, twelve trunks of three ages, each turned and sized apart
const AGES = [0.55, 0.8, 1.05], TRUNKS = 12;

export const siteLand = (land: { made?: MadeKind } | undefined) => land?.made && siteOf(land.made);
export function deadTreesOf(land: { made?: MadeKind } | undefined) {
  const site = siteLand(land);
  return site ? recordedSite(site.site, PAINT_UM).deadTrees : undefined;
}

// source: living-ground/place.ts snags; a trunk of the shared set, sized to the height its land gives it
export function* deadIn(body: NonNullable<PlaceContext['body']>, cell: Cell): Iterable<Standing> {
  const dead = deadTreesOf(body.land), made = dead && siteCell(body, cell);
  if (!made) return;
  const ground = recordedSite(siteLand(body.land)!.site, PAINT_UM), species = placedSpecies(dead.species), forms = sharedForms(species, false);
  const weathered = { silicaM: dead.silica ? capillaryRiseM({ ...TRACHEID, gravityMS2: body.gravity ?? 9.81 }) : 0 };
  const farForms = forms.flatMap((as, far) => as.snag ? [{ far, age: as.age, highM: stubM(as, dimensions(species, as)) }] : []);
  for (const { x, y, tallM, lean, seed } of dead.standing(...made.box)) {
    const trunk = seed % TRUNKS, age = AGES[trunk % AGES.length]!, as: Place = { age, seed: 101 + 37 * trunk, crowd: 0.8, snag: true };
    const far = farForms.reduce((a, b) => Math.abs(b.age - age) < Math.abs(a.age - age) ? b : a);
    const at = made.there(x, y, ground.height(x, y, HEIGHT_CELL_M) - SUNK_M);
    if (!made.uv(at)) continue;
    const foot = made.there(x, y, 0), tip = made.there(x + lean[0], y + lean[1], 1);
    const form: FormKey = { species: dead.species, stand: trunk % 4, g: GRAVITY_TENTHS, as, weathered }, size = tallM / stubM(as, dimensions(species, as));
    yield {
      at, up: [tip[0] - foot[0], tip[1] - foot[1], tip[2] - foot[2]], turn: 2 * Math.PI * (seed & 255) / 256, form, size,
      own: (seed >>> 4 & 255) / 255, turned: 0, bare: 0, tallM: tallOf(form) * size, far: far.far, farSize: tallM / far.highM,
      set: { species: dead.species, weathered, style: 'tree', g: GRAVITY_TENTHS } };
  }
}
