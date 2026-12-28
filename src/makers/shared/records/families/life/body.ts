import type { Result } from '../../../../../core/result';
import { listBaseBodyDesigns, type BaseBodyDesign, type BasePartSpec } from '../../../../life/creatures/growth/bases';
import { bodyOf } from '../../../../life/creatures/face';
import { limbSums } from '../../../../life/creatures/cast/limb-sums';
import type { BodyBuildFault, GrownBody, PatternWord } from '../../../../life/creatures/growth/types';
import { HOLDS, type Family, type Law } from '../../family';
import type { Handles, NumberHandle, Original, Path } from '../../form';
import { bonesSketch } from '../../sketch/bones';
import { homeOfBody } from './body-homes';
import { byFactor, tint } from '../near';

type Grown = Result<GrownBody, BodyBuildFault>;
const grow = (design: BaseBodyDesign): Grown => bodyOf({ id: design.id, seed: 1, design, kind: design.kind, massKg: design.referenceMassKg, heightM: design.referenceHeightM, lengthM: design.referenceLengthM, canopyRadiusM: design.canopyRadiusM, trophic: design.trophic });

const kin = (part: BasePartSpec): string => part.id.replace(/[\d_]+/g, ' ').trim() || part.role;
const FITS: Partial<Readonly<Record<BasePartSpec['role'], string>>> = { leg: 'limb', arm: 'limb', wing: 'limb', fin: 'limb', tail: 'tail', horn: 'horn', bough: 'bough' };
const PATTERNS: readonly PatternWord[] = ['plain', 'countershaded', 'banded', 'spotted', 'mottled', 'ringed', 'veined', 'striped'];
function handles(design: BaseBodyDesign): Handles {
  const { parts } = design, numbers: Record<string, NumberHandle> = {}, found = new Map<string, { value: number; at: Path[] }>();
  const add = (key: string, value: number | undefined, at: Path) => { if (value) { const had = found.get(key); if (had) had.at.push(at); else found.set(key, { value, at: [at] }); } };
  parts.forEach((p, i) => {
    p.segments.forEach((s, j) => {
      const at: Path = ['parts', i, 'segments', j];
      add(`${kin(p)} length`, s.lengthM, [...at, 'lengthM']); add(`${kin(p)} width`, s.radiusM, [...at, 'radiusM']); add(`${kin(p)} blade`, s.acrossM, [...at, 'acrossM']);
    });
  });
  for (const [key, { value, at }] of found) numbers[key] = byFactor(value, at, 'm', { group: 'size', hangs: 0.85 });
  const rest = parts.flatMap((p, i) => (['forwardOffsetM', 'sideOffsetM', 'upOffsetM'] as const).filter(f => p[f]).map((f): Path => ['parts', i, f]));
  numbers['size of the rest'] = byFactor(design.referenceHeightM, [['referenceHeightM'], ['referenceLengthM'], ['canopyRadiusM'], ['eyeRadiusM'], ['rootPosM', 0], ['rootPosM', 1], ['rootPosM', 2], ...rest], 'm', { group: 'size', hangs: 1 });
  numbers.coat = tint([['primaryRgb'], ['secondaryRgb']], 'reflectance');
  return { numbers, choices: { pattern: { at: ['patternWord'], options: PATTERNS } }, parts: Object.fromEntries(parts.flatMap(p => p.parentPartId !== null && FITS[p.role] && (FITS[p.role] !== 'limb' || p.mirrorPair) ? [[p.id, { fits: FITS[p.role]! }]] : [])) };
}

const longOf = (p: BasePartSpec): number => p.segments.reduce((sum, s) => sum + s.lengthM, 0);
const sized = (p: BasePartSpec, k: number): BasePartSpec => ({ ...p, ...p.forwardOffsetM !== undefined && { forwardOffsetM: p.forwardOffsetM * k }, sideOffsetM: p.sideOffsetM * k, upOffsetM: p.upOffsetM * k, segments: p.segments.map(s => ({ ...s, lengthM: s.lengthM * k, radiusM: s.radiusM * k, ...s.acrossM !== undefined && { acrossM: s.acrossM * k } })) });
function lent(own: BaseBodyDesign, slot: string, donor: BaseBodyDesign, donorSlot: string): BaseBodyDesign {
  const place = own.parts.find(p => p.id === slot), given = donor.parts.find(p => p.id === donorSlot);
  if (!place || !given) return own;
  const k = place.role === given.role ? longOf(place) / longOf(given) : own.referenceHeightM / donor.referenceHeightM, { footKind: _, ...where } = place, limb = sized(given, k);
  const digits = donor.parts.filter(p => p.parentPartId === given.id && p.role === 'digit').map(p => ({ ...sized(p, k), id: `${slot}_${p.id}`, parentPartId: slot }));
  const part: BasePartSpec = { ...where, role: given.role, segments: limb.segments, limitsMinRad: given.limitsMinRad, limitsMaxRad: given.limitsMaxRad, ...given.footKind && { footKind: given.footKind } };
  return { ...own, parts: [...own.parts.filter(p => !(p.parentPartId === slot && p.role === 'digit')).map(p => p.id === slot ? part : p), ...digits] };
}

const volume = ({ parts }: BaseBodyDesign): number => parts.reduce((sum, p) => sum + (p.mirrorPair ? 2 : 1) * p.ringCount * p.segments.reduce((all, s) => all + s.radiusM ** 2 * s.lengthM, 0), 0);
const CLOSE = 1e-6;
const weighs: Law<BaseBodyDesign> = {
  name: 'It weighs what its flesh weighs',
  judge(body, original) {
    const kg = original.referenceMassKg * volume(body) / volume(original);
    return Math.abs(kg / body.referenceMassKg - 1) < CLOSE ? HOLDS : { holds: false, why: 'Its weight follows its flesh', mended: { ...body, referenceMassKg: kg } };
  },
};
const grows: Law<BaseBodyDesign> = {
  name: 'A body grows from it',
  judge(body) { const made = grow(body); return made.ok ? HOLDS : { holds: false, why: 'reason' in made.error && typeof made.error.reason === 'string' ? made.error.reason : made.error.kind }; },
};

const own = (design: BaseBodyDesign): boolean => design.sourceKind !== 'plans-design' && design.playerVisible;
function family(name: 'body' | 'plant', isOne: (d: BaseBodyDesign) => boolean): Family<BaseBodyDesign, Grown> {
  const kind = name === 'plant' ? 'plant' : 'creature';
  const originals = () => listBaseBodyDesigns().filter(d => own(d) && isOne(d)).map((body): Original & { readonly body: BaseBodyDesign } => ({ id: `${kind}:${body.id}`, name: body.id.replace(/-/g, ' '), author: 'hand', body, goesWith: [body.homeKind ?? body.sourceKind], imagined: 'life', ...homeOfBody(body, limbSums(body, 1, body.referenceMassKg)) }));
  return { name, kind, laws: [weighs, grows], originals, handles, lent, named: (body, id) => ({ ...body, id }), build: grow, rough: d => { const made = grow(d); return made.ok ? bonesSketch(made.value.bones, d.primaryRgb) : ''; } };
}
export const bodies = family('body', d => d.kind !== 'plant');
export const plants = family('plant', d => d.kind === 'plant');
