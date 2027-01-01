import type { CompiledBody } from '../../../shared/motion/record';
import type { Bone, Line, Shape } from './lines';
import type { BaseBodyDesign } from '../growth/bases';
import { getBaseBodyDesign } from '../growth/bases';
import type { BoneSegment, CoatSpec, GrownBody, Vec3 } from '../growth/types';

const apartM = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function linesOf(bones: readonly BoneSegment[]): BoneSegment[][] {
  const lines: BoneSegment[][] = [];
  for (const bone of bones) {
    const line = lines.at(-1), before = line?.at(-1);
    if (before && before.jointToId === bone.jointFromId && before.role === bone.role) line!.push(bone);
    else lines.push([bone]);
  }
  return lines;
}

const alongOf = (line: readonly BoneSegment[]): number[] => line.reduce((at, { startM, endM }) => [...at, at.at(-1)! + apartM(startM, endM)], [0]);

function radiusAlong(line: readonly BoneSegment[], of: (bone: BoneSegment) => readonly [number, number]): (share: number) => number {
  const at = alongOf(line), allM = at.at(-1)!;
  const knots = line.flatMap((bone, i) => {
    const [from, to] = of(bone), middle = [(at[i]! + at[i + 1]!) / 2, (from + to) / 2] as const;
    return [...i ? [] : [[0, from] as const], middle, ...i === line.length - 1 ? [[allM, to] as const] : []];
  });
  return share => {
    const x = share * allM, i = Math.max(1, knots.findIndex(([m]) => m >= x)), [a, ra] = knots[i - 1]!, [b, rb] = knots[i]!;
    return ra + (rb - ra) * Math.min(1, Math.max(0, (x - a) / Math.max(1e-9, b - a)));
  };
}

const RADII = 9;
// source: ESTIMATE from horse, wolf and lizard skulls, the eye lies two fifths of the way from the neck to the nose
const EYE_SHARE = 0.4;
function eyesOf({ senses }: GrownBody, lines: readonly Line[]): Shape['eyes'] {
  const on = lines.map(({ role }) => role).lastIndexOf('head'), eye = senses.find(({ kind, offsetM }) => kind === 'eye' && offsetM[1] >= 0);
  if (on < 0 || !eye) return [];
  const [, asideM, highM] = eye.offsetM;
  return [{ on, share: EYE_SHARE, roundDeg: Math.atan2(asideM, highM) * 180 / Math.PI, radiusM: eye.apertureRadiusM,
    pair: senses.some(other => other.kind === 'eye' && other.jointId === eye.jointId && other.offsetM[1] < 0) }];
}

const volumeM3 = (lines: readonly Line[]): number => lines.reduce((sum, { pointsM, wideM, deepM }) => {
  const longM = pointsM.slice(1).reduce((all, p, i) => all + apartM(pointsM[i]!, p), 0);
  return sum + Math.PI * longM * wideM.reduce((all, w, i) => all + w * deepM[i]!, 0) / wideM.length;
}, 0);

const skinOfCoat = ({ word, pattern, primaryRgb, secondaryRgb, thicknessM, gloss, translucency }: CoatSpec): Shape['coat'] =>
  ({ word, pattern, back: primaryRgb, belly: secondaryRgb, thicknessM, gloss, translucency });

export function shapeOf(body: GrownBody, { indexById, joints }: CompiledBody): Shape | undefined {
  if (!body.bones.length) return undefined;
  const parentOf = new Map(body.joints.map(j => [j.id, j.parent] as const));
  const segments = linesOf(body.bones), holds = (line: readonly BoneSegment[], joint: string | null | undefined) =>
    line.some(b => b.jointFromId === joint || b.jointToId === joint);
  const bare = segments.map((line, i): Line => {
    const first = line[0]!, joint = first.jointFromId, up = parentOf.get(joint);
    const on = segments.findIndex((other, k) => k < i && (holds(other, joint) || holds(other, up)));
    const thick = radiusAlong(line, b => [b.radiusStartM, b.radiusEndM]), across = radiusAlong(line, b => b.acrossM ? [b.acrossM, b.acrossM] : [b.radiusStartM, b.radiusEndM]);
    const shares = Array.from({ length: RADII }, (_, k) => k / (RADII - 1));
    return { role: first.role, on, bones: line.map((b): Bone => ({ joint: indexById.get(b.jointFromId)! })),
      pointsM: [first.startM, ...line.map(b => b.endM)], wideM: shares.map(across), deepM: shares.map(thick) };
  });
  const density = body.material.densityKgM3 > 0 ? Math.min(1100, Math.max(700, body.material.densityKgM3)) : 1000;
  // source: ESTIMATE, bones carry less flesh than the whole weighs: the girth grows until the skin holds the mass, by no more than half
  const girth = Math.min(1.5, Math.max(0.8, Math.sqrt(body.totalMassKg / density / Math.max(1e-12, volumeM3(bare)))));
  const lines = bare.map(line => line.role === 'trunk' || line.role === 'neck' || line.role === 'leg' || line.role === 'tail' ? { ...line,
    wideM: line.wideM.map((w, k) => w * fuller(line, girth, k)), deepM: line.deepM.map((d, k) => d * fuller(line, girth, k)) } : line);
  const base = getBaseBodyDesign(body.baseId), fleshed = base.ok ? base.value.flesh : undefined;
  const flesh = fleshed && base.ok && { base: body.baseId, scale: +(trunkM(body) / baseTrunkM(base.value)).toFixed(5),
    joints: joints.map(({ record: { id }, restWorldM: [x, y, z] }, index) => [id, index, [+x.toFixed(5), +y.toFixed(5), +z.toFixed(5)]] as const) };
  return { ...flesh && { flesh }, id: `${body.speciesId}|${body.baseId}`, longM: Math.max(body.lengthM, body.heightM), lines, eyes: eyesOf(body, lines), coat: skinOfCoat(body.coat) };
}

const fuller = (line: Line, girth: number, k: number): number => line.role === 'leg' ? 1 + (girth - 1) * Math.max(0, 1 - 2 * k / (RADII - 1)) : girth;

const trunkM = (body: GrownBody): number => body.bones.reduce((sum, { role, lengthM }) => role === 'trunk' ? sum + lengthM : sum, 0);
const baseTrunkM = ({ parts }: BaseBodyDesign): number => parts.reduce((sum, { role, segments }) => role === 'trunk' ? segments.reduce((all, { lengthM }) => all + lengthM, sum) : sum, 0);
