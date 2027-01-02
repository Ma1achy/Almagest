import { rockPages, type RockCells } from '../../ground/rocks';
import { placementOf } from './placement';
import { depositReader } from './deposit-jobs';
import { Waves } from '../../../run/level/waves';
import { SECOND } from '../../../../universe/time/clock';
import { depositPages, pageReadings, type DepositPages } from './deposits';
import type { SurfaceRecipe } from '../../../simulate/matter/patterns';
import { cornerShares, type CornerShares } from './corners';
import { withAirLight } from '../../../simulate/light/air-light';
import type { WithDaylight } from '../../../../makers/shared/light/sources/daylight';
import { failed, succeeded } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import { materialRow, NONE, type Cause, type MaterialRow } from '../../../../core/physics/matter/types';
import type { Bands } from '../../../../core/physics/light/emission/bands';
export { visibleBands } from '../../../../core/physics/matter/substances/paint';
import type { Answer, Face, Faces, PlaceAsked, Spot, Take, UniverseAsked } from '../../../../universe/address/faces';
import type { Incident, LightOf } from '../../../../makers/shared/light/gives';
import { placeKey, placeParts, WHOLE_UNIVERSE } from '../../../../universe/address/place-key';
import type { GroundSamples, PictureOf, SurfaceHere } from '../gives';

type Substances = Faces['substances'] extends Face<infer Given> ? Given : never;

export { surfaceFault } from '../../../simulate/matter/surface/fault';

export function recipeAt(picture: PictureOf, catalogue: Substances | undefined, spot: Spot, page?: GroundSamples): Answer<{ here: SurfaceHere; recipe: MaterialRow }> {
  const found = page ? picture.surface(spot, page) : picture.surface(spot);
  if (!found.ok) return found;
  if (found.value.recipe) {
    const here = found.value;
    const recipe: SurfaceRecipe = catalogue?.arrange ? catalogue.arrange(found.value.recipe) : found.value.recipe;
    const rows = !page && here.page && here.groundFields ? picture.palette?.(here.page.names) : undefined;
    if (rows && !rows.ok) return rows;
    const placement = page ? here.placement : placementOf(here, recipe, catalogue, spot, rows?.value.rows, picture.design);
    return succeeded({ here: { ...here, placement }, recipe });
  }
  const here = found.value;
  if (!catalogue) return failed({ kind: 'part-not-in-yet', what: 'material for ' + here.stuffId });
  if (here.source === 'ground') {
    const ground = catalogue.at(spot);
    if (!ground.ok) return ground;
    const { recipe, age, wet, kelvin, why, waterReturn } = ground.value;
    const cause = here.cause && { ...here.cause, age };
    const placement = here.placement && { ...here.placement, reason: here.placement.reason + '. ' + why };
    return succeeded({ recipe, here: { ...here, placement, cause, weather: { wet, kelvin }, waterReturn } });
  }
  if (here.source === 'substance') {
    const stuff = catalogue.stuff({ id: here.stuffId });
    if (!stuff.ok) return stuff;
    const recipe = materialRow({ sub: [stuff.value.row, NONE, NONE, NONE], rough: here.roughness, thickM: here.coveredM });
    return succeeded({ here, recipe });
  }
  const recipe = catalogue.material(found.value.stuffId);
  return recipe.ok ? succeeded({ here: found.value, recipe: recipe.value }) : recipe;
}

export interface SurfacePoint {
  readonly corners?: CornerShares;
  readonly weather?: SurfaceHere['weather'];
  readonly waterReturn?: SurfaceHere['waterReturn'];
  readonly heightM?: number;
  readonly nearby?: NonNullable<SurfaceHere['sky']>['returns'];
  readonly recipe: MaterialRow;
  readonly normal: Vec3;
  readonly pointM: Vec3;
  readonly cause: Cause;
  readonly light: Incident & { surroundings?: { up: Vec3; groundNmgy: Vec3; behindNmgy: Vec3 } };
  readonly placement?: SurfaceHere['placement'];
}
export type SurfaceFaces = Pick<Faces, 'picture' | 'light'> & { universe?: UniverseAsked; take: Take; substances?: Faces['substances'] };
export async function mappedPicture(face: Faces['picture'], asked: PlaceAsked): Promise<Answer<PictureOf>> {
  const picture = await face.of(asked);
  if (!picture.ok) return picture;
  const map = await picture.value.mapSoon?.();
  return map && !map.ok ? map : picture;
}
export async function surfaceFaces(take: Take, universe?: UniverseAsked): Promise<Answer<SurfaceFaces>> {
  const picture = await take('picture');
  if (!picture.ok) return picture;
  const light = await take('light');
  if (!light.ok) return light;
  const substances = await take('substances');
  if (!substances.ok) return substances;
  return succeeded({ picture: picture.value, universe, take, light: light.value, substances: substances.value });
}

export async function lightAtBody(face: Faces['light'], asked: PlaceAsked, design?: PictureOf['design'], bands?: Bands): Promise<Answer<Pick<LightOf, 'incident' | 'daylight'>>> {
  if (design) {
    const sky = await face.of({ ...asked, address: WHOLE_UNIVERSE });
    if (!sky.ok) return sky;
    if (!sky.value.overDesign) return failed({ kind: 'part-not-in-yet', what: 'light over the design' } as const);
    return withAirLight(sky.value.overDesign(asked.moment, design), bands);
  }
  const parts = placeParts(asked.address);
  const sourceAt = parts.ok && parts.value.ground ? { ...asked, address: placeKey({ ...parts.value, ground: undefined }) } : asked;
  const light = await face.of(sourceAt);
  return light.ok ? withAirLight(light.value, bands) : light;
}

export async function catalogueFor(_picture: PictureOf, take: Take, asked: PlaceAsked, mode: 'full' | 'deposits' | 'edits' = 'full'): Promise<Answer<Substances | undefined>> {
  const substances = await take('substances');
  if (!substances.ok) return substances;
  if (mode === 'full') return substances.value.of(asked);
  const base = await substances.value.of({ address: WHOLE_UNIVERSE, moment: asked.moment });
  if (!base.ok) return base;
  if (mode === 'edits' && base.value.withEdits) return base.value.withEdits(asked);
  if (mode === 'deposits' && base.value.atDeposits) return base.value.atDeposits(asked);
  return substances.value.of(asked);
}

type Sample = (spot: Spot, bands: Bands, page?: GroundSamples, eyeM?: Vec3) => Answer<SurfacePoint>;
// source: ESTIMATE, what the wind, the water and the snow have laid on a ground changes over days
const DEPOSITS_LAST = 86_400n * SECOND;
// source: OURS, what the pages of a place were given last, which outlives each reading of the place; `changes` counts what was moved there
export interface KeptPages { readonly deposits: DepositPages; readonly rocks: RockCells; readonly waves: Waves; changes: number }
export const keptPages = (waves = new Waves()): KeptPages => ({ deposits: new Map(), rocks: new Map(), waves, changes: 0 });

export async function atPlace(faces: SurfaceFaces, asked: PlaceAsked, mode: 'full' | 'deposits' | 'packed' = 'full', kept = keptPages(), bands?: Bands): Promise<Answer<WithDaylight & { readonly litIn?: Bands } & Pick<PictureOf, 'palette'> & { sample: Sample; rocks?: ReturnType<typeof rockPages>; deposits?: ReturnType<typeof depositPages> }>> {
  const picture = await (mode === 'packed' ? faces.picture.of(asked) : mappedPicture(faces.picture, asked));
  if (!picture.ok) return picture;
  const light = await lightAtBody(faces.light, asked, picture.value.design, bands);
  const worker = mode === 'packed' && !picture.value.design && faces.universe;
  const source = picture.value.design || worker ? 'edits' : mode === 'packed' ? 'deposits' : mode;
  const catalogue = await catalogueFor(picture.value, faces.take, asked, source);
  if (!catalogue.ok) return catalogue;
  if (!light.ok) return light;
  const original = picture.value.palette;
  const arrange = catalogue.value?.arrange;
  const palette: PictureOf['palette'] = original && (names => {
    const answer = original(names);
    if (!answer.ok || !arrange) return answer;
    return succeeded({ ...answer.value, rows: answer.value.rows.map(row => row && arrange(row)) });
  });
  const read = !picture.value.design && catalogue.value?.deposits;
  const nodes = read && pageReadings(read);
  const sample: Sample = (spot, bands, page, eyeM): Answer<SurfacePoint> => {
    const found = recipeAt(picture.value, catalogue.value, spot, page);
    if (!found.ok) return found;
    const { here, recipe } = found.value;
    if (!here.cause || !here.pointM) return failed({ kind: 'part-not-in-yet', what: 'surface causes and position in the material' });
    const beam = light.value.incident({ ...spot, eyeM, horizonSine: here.sky?.horizonSine, heightM: here.heightM }, bands);
    if (!beam.ok) return beam;
    let corners: CornerShares | undefined;
    if (page?.names.length && palette && here.triangle !== undefined) {
      const colours = palette(page.names);
      if (!colours.ok) return colours;
      const data = nodes && page.rows ? nodes(page, page.rows) : undefined;
      if (data && !data.ok) return data;
      corners = cornerShares(page, colours.value.rows, here.triangle, data?.value);
    }
    return succeeded({ recipe, corners, weather: here.weather, waterReturn: here.waterReturn, heightM: here.heightM, nearby: page && here.sky?.returns, placement: here.placement, normal: here.normal, pointM: here.pointM, cause: here.cause, light: beam.value });
  };
  const moment = asked.moment - asked.moment % DEPOSITS_LAST, stamp = moment + '/' + kept.changes;
  const deposits = worker ? depositPages(depositReader(worker, { ...asked, moment }), kept.waves, kept.deposits, stamp) : read ? depositPages(read, kept.waves, kept.deposits, stamp) : undefined;
  const rocks = picture.value.rockAt && rockPages(picture.value.rockAt, kept.waves, kept.rocks, String(kept.changes));
  return succeeded({ sample, palette, rocks, deposits, daylight: light.value.daylight, litIn: bands });
}
