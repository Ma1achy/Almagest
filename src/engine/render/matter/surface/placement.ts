import { sectionFacts } from '../../../simulate/matter/sections';
import { family } from '../../../simulate/matter/families';
import { surfaceFault } from '../../../simulate/matter/surface/fault';
import type { SurfaceRecipe } from '../../../simulate/matter/patterns';
import type { Face, Faces, Spot } from '../../../../universe/address/faces';
import type { PictureOf, SurfaceHere } from '../gives';

type Catalogue = Faces['substances'] extends Face<infer T> ? T : never;
export function placementOf(here: SurfaceHere, recipe: SurfaceRecipe, catalogue: Catalogue | undefined, spot: Spot,
  rows?: readonly (SurfaceRecipe | null)[], design?: PictureOf['design']) {
  if (!here.placement) return undefined;
  const fields = here.groundFields;
  const evidence = fields && !design ? catalogue?.evidence?.({ ...spot, heightM: here.heightM }) : undefined;
  const names = here.page?.names;
  const contributors = fields && names && rows && [...names, 'pebbles'].flatMap((name, i) => {
    const share = i === names.length ? fields.pebbles : fields.shares[name];
    if (!share) return [];
    const row = rows[i];
    const record = row && catalogue?.arrange ? catalogue.arrange(row) : row;
    return [{ name, share, sections: record && sectionFacts(record), recipe: record ?? { kind: 'part-not-in-yet', what: 'surface recipe for ' + name } }];
  });
  const missing = evidence && [...new Set(Object.values(evidence).flatMap(sample => sample.ok ? [] : [surfaceFault(sample.error)]))];
  const source = evidence?.minerals;
  const motion = evidence?.transport;
  const transport = motion?.ok ? motion.value : undefined;
  const reasons = [here.stuffId];
  if (source?.ok) reasons.push(source.value.why);
  if (fields && contributors) {
    reasons.push('The ground supplies the shares at the three corners');
    if (transport && contributors.some(item => 'layers' in item.recipe && item.recipe.family === family('grains') && item.recipe.own[4] && item.recipe.own[5])) {
      reasons.push(transport.by === 'wind' ? 'Wind sets the direction of sand ripples' : 'The current sets the direction of sand ripples');
    }
    if (evidence?.waters.ok && evidence.waters.value.bodyKind === 'sea' && fields.pebbles) {
      reasons.push('Tide and waves sort loose stones by height in the wash');
    }
  }
  if (fields?.pebbles) reasons.push('Loose stones stand above the finer ground');
  if (contributors?.some(item => item.sections?.length)) reasons.push('Exposed pieces show a cut through their parent rock');
  if (recipe.reason) reasons.push(recipe.reason);
  return { ...here.placement, reason: reasons.join('. '), layers: recipe.layers, missingEdits: catalogue?.missingEdits,
    contributors, deposition: fields && !design ? { kind: 'part-not-in-yet', what: 'cause of each ground share' } : undefined,
    shares: fields?.shares, pebbles: fields?.pebbles, transport, evidence, missing };
}
