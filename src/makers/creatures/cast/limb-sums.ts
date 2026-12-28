import { WING_CHORD, type BaseBodyDesign, type BasePartSpec } from '../growth/bases/design';
import { usualWingM2, type LimbSums } from '../media';

const long = (p: BasePartSpec): number => p.segments.reduce((sum, s) => sum + s.lengthM, 0);
const many = (p: BasePartSpec): number => (p.mirrorPair ? 2 : 1) * Math.max(1, p.ringCount);
const bladeOf = (p: BasePartSpec): number => many(p) * p.segments.reduce((sum, s) => sum + s.lengthM * (s.acrossM ?? 0), 0);
const total = (parts: readonly BasePartSpec[], of: (p: BasePartSpec) => number): number => parts.reduce((sum, p) => sum + of(p), 0);
const mean = (parts: readonly BasePartSpec[], of: (p: BasePartSpec) => number): number => parts.length ? total(parts, of) / parts.length : 0;

// source: ours: a wing up to this share of the usual size is stiff and short enough to beat under water
const DIVING_WING = 0.7;
const FIN_CHORD = 0.4;
const bladeOr = (p: BasePartSpec, chord: number): number => bladeOf(p) || many(p) * chord * long(p) ** 2;
export function limbSums(design: Pick<BaseBodyDesign, 'parts' | 'kind' | 'referenceLengthM' | 'rootPosM'>, k: number, massKg: number): LimbSums {
  const { parts, kind } = design, of = (role: BasePartSpec['role']) => parts.filter(p => p.role === role), legs = of('leg'), wings = of('wing'), fins = of('fin'), arms = of('arm');
  const wingM2 = total(wings, p => bladeOr(p, WING_CHORD)) * k * k, toes = of('digit'), webs = total([...legs, ...toes], bladeOf), tails = total(of('tail'), bladeOf), finBlade = total(fins, p => bladeOr(p, FIN_CHORD));
  const dives = wingM2 > 0 && wingM2 <= DIVING_WING * usualWingM2(massKg) * 1.0001, fore = [...legs, ...arms].filter(p => p.footKind === 'claw' || p.role === 'arm').sort((a, b) => b.attachShare - a.attachShare || b.pairIndex - a.pairIndex)[0];
  const trunk = of('trunk'), wideM = 2 * mean(trunk.length ? trunk : parts.slice(0, 1), p => mean([p], q => total([q], r => r.segments.reduce((sum, s) => sum + s.radiusM * s.lengthM, 0)) / long(q)));
  return {
    legs: total(legs, many), legLengthM: mean(legs, long) * k, hipM: Math.max(mean(legs, long) * 0.8, 1e-4) * k, footAcrossM: (mean(legs, p => p.segments.at(-1)?.acrossM ?? 0) + (legs.length ? total(toes, p => p.segments[0]?.acrossM ?? 0) / legs.length : 0)) * k,
    clawed: legs.some(p => p.footKind === 'claw'), hands: total(arms, many), diggers: fore ? many(fore) : 0, digStoutness: fore ? fore.segments.reduce((sum, s) => sum + s.radiusM * s.lengthM, 0) / long(fore) ** 2 : 0,
    paddles: total(fins.filter(p => p.mirrorPair), many), bladeM2: (webs + tails + finBlade) * k * k + (dives ? wingM2 / 2 : 0), wingM2, gas: of('float').length > 0,
    rooted: kind === 'plant' || kind === 'builder' && !of('float').length && !legs.length && !wings.length && !fins.length || !!of('stem').length, slender: design.referenceLengthM / Math.max(wideM, 1e-9), lengthM: design.referenceLengthM * k,
  };
}
