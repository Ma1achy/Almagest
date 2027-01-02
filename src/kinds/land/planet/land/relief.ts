import { FINEST_TEXEL_M, texelM } from '../../../../core/math/geometry/cube';
import { failed, succeeded } from '../../../../core/result';
import { atPlace } from '../../../../engine/run/fields/addressed';
import type { LandformHere } from '../../../../makers/land/terrain/landforms/gives';
import { sayFault, type Answer, type PlaceAsked, type Take } from '../../../../universe/address/faces';

export function signedRelief(forms: readonly LandformHere[]): Answer<{ heightChangeM: number; why: string[] }> {
  let heightChangeM = 0;
  const why: string[] = [];
  for (const form of forms) for (const part of form.parts ?? []) {
    if (part.heightChangeM === undefined) continue;
    heightChangeM += part.heightChangeM;
    why.push(form.id + ' ' + part.heightChangeM + ' m. ' + form.why);
  }
  if (!why.length) return failed({ kind: 'part-not-in-yet', what: 'signed height changes here' });
  return succeeded({ heightChangeM, why });
}

type GroundPoint = {
  readonly point: { readonly dir?: readonly [number, number, number]; readonly groundLevel?: number };
  body(): { readonly radius: number } | undefined;
};

export const reliefField = {
  id: 'ground.relief', name: 'Signed relief', unit: 'm', scale: 'ground', shape: 'ground',
  family: 'generation', science: 'geology', state: 'used', range: 'sample', colour: 'linear',
  source: 'Sum of traced height changes at the map date', reads: [], faces: ['landforms'] as const,
  finest: 'terrain level down to ' + FINEST_TEXEL_M + ' m', cost: 'one ground sample',
  async from(asked: PlaceAsked, take: Take): Promise<Answer<(site: GroundPoint) => number | string | undefined>> {
    const forms = await atPlace(take, 'landforms', asked);
    if (!forms.ok) return forms;
    return succeeded(({ point, body }: GroundPoint) => {
      const world = body();
      if (!point.dir || !world || point.groundLevel === undefined) return;
      const answer = forms.value.at({ direction: [...point.dir], cellM: texelM(world.radius, point.groundLevel) });
      if (!answer.ok) return sayFault(answer.error);
      const measured = signedRelief(answer.value);
      return measured.ok ? measured.value.heightChangeM : sayFault(measured.error);
    });
  },
} as const;
