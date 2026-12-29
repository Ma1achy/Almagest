import { failed, succeeded, unhandled } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Cause, MaterialRow } from '../../../../core/physics/matter/types';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Answer, AnswerFault, Face, Faces, PlaceAsked, Spot, Take } from '../../../../universe/address/faces';
import type { LightOf } from '../../../../makers/shared/light/gives';
import type { PictureOf, SurfaceHere } from '../gives';

type Substances = Faces['substances'] extends Face<infer Given> ? Given : never;

export function surfaceFault(error: AnswerFault) {
  switch (error.kind) {
    case 'nothing-there': return 'No ' + error.what + ' here';
    case 'part-not-in-yet': return error.what + ' not in yet';
    case 'not-in-yet': return error.face + ' not in yet';
    case 'not-loaded': return error.face + ' did not load. ' + error.why;
    case 'outside-law': return error.says;
    case 'off': return error.giver + ' is off';
    case 'circle': return 'Break the cycle through ' + error.path.join(', ');
    default: return unhandled(error);
  }
}

export interface Incident {
  readonly sun: Vec3;
  readonly angularRadiusRad: number;
  readonly directNmgy: Vec3;
  readonly shadow: number;
  readonly skyNmgy: Vec3;
}
interface Lit extends LightOf { incident?(spot: Spot, bands: Bands): Answer<Incident> }
interface Located extends SurfaceHere {
  readonly cause?: Cause;
  readonly pointM?: Vec3;
  readonly placement?: { index: number; reason: string };
}

export function recipeAt(picture: PictureOf, catalogue: Substances, spot: Spot): Answer<{ here: Located; recipe: MaterialRow }> {
  const found = picture.surface(spot);
  if (!found.ok) return found;
  const recipe = catalogue.material(found.value.stuffId);
  return recipe.ok ? succeeded({ here: found.value, recipe: recipe.value }) : recipe;
}

export interface SurfacePoint {
  readonly recipe: MaterialRow;
  readonly normal: Vec3;
  readonly pointM: Vec3;
  readonly cause: Cause;
  readonly light: Incident;
  readonly placement?: Located['placement'];
}
export type SurfaceFaces = Pick<Faces, 'picture' | 'substances' | 'light'>;
export async function surfaceFaces(take: Take): Promise<Answer<SurfaceFaces>> {
  const picture = await take('picture');
  if (!picture.ok) return picture;
  const substances = await take('substances');
  if (!substances.ok) return substances;
  const light = await take('light');
  if (!light.ok) return light;
  return succeeded({ picture: picture.value, substances: substances.value, light: light.value });
}

export async function atPlace(faces: SurfaceFaces, asked: PlaceAsked): Promise<Answer<(spot: Spot, bands: Bands) => Answer<SurfacePoint>>> {
  const [picture, catalogue, light] = await Promise.all([faces.picture.of(asked), faces.substances.of(asked), faces.light.of(asked)]);
  if (!picture.ok) return picture;
  if (!catalogue.ok) return catalogue;
  if (!light.ok) return light;
  const source: Lit = light.value;
  return succeeded((spot, bands): Answer<SurfacePoint> => {
    const found = recipeAt(picture.value, catalogue.value, spot);
    if (!found.ok) return found;
    const { here, recipe } = found.value;
    if (!here.cause || !here.pointM) return failed({ kind: 'part-not-in-yet', what: 'surface causes and position in the material' });
    if (!source.incident) return failed({ kind: 'part-not-in-yet', what: 'incident sunlight, sky and shadow at the surface' });
    const beam = source.incident(spot, bands);
    if (!beam.ok) return beam;
    return succeeded({ recipe, placement: here.placement, normal: here.normal, pointM: here.pointM, cause: here.cause, light: beam.value });
  });
}
