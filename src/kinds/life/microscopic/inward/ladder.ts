import { STEP } from '../../../../makers/shared/small/ladder';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { StuffElement } from '../../../../core/physics/matter/substances/tables/elements';
import type { AnswerFault } from '../../../../universe/address/faces';
import type { Moment } from '../../../../universe/time/clock';
import type {
  InwardChild,
  InwardConservation,
  InwardShare,
  InwardStep,
  InwardStepReading,
  InwardStructure,
  InwardWalk,
} from '../gives';
import { formatInwardAddress, seedForInward, splitInwardAddress, type InwardSegment } from './address';
import { atomicNumberShares, normalizeShares, type InwardProfile } from './chemistry';
import { atomMassKgOf, elementPhysics, eyeForScale, inwardMotionAt } from './physics';
import { u01 } from '../noise';

// source: 1 fm = 1e-15 m (proton charge radius 0.8409 fm); sub-nucleon quark structure is not in yet
const MIN_SIZE_M = 1e-15;
const ATOM_UPPER_M = 3.0e-10;
const NUCLEUS_UPPER_M = 2.0e-12;

function stepBoundaries(profile: InwardProfile): readonly { readonly step: InwardStep; readonly sizeM: number }[] {
  const { subject, grainM, cellM, fibreM, molecule, primaryElement } = profile;
  const atomM = elementPhysics(primaryElement).radiusM * 2;
  const nucleusM = elementPhysics(primaryElement).nuclearRadiusM * 2;
  if (subject === 'leaf' || subject === 'wood' || subject === 'skin' || subject === 'alien') {
    const firstSub = Math.max(cellM, fibreM);
    const secondSub = Math.min(cellM, fibreM);
    const cellFirst = cellM >= fibreM;
    return [
      { step: 'grain', sizeM: Math.max(grainM, firstSub * 4) },
      { step: cellFirst ? 'cell' : 'fibre', sizeM: firstSub },
      { step: cellFirst ? 'fibre' : 'cell', sizeM: secondSub },
      { step: 'molecule', sizeM: molecule.sizeM },
      { step: 'atom', sizeM: atomM },
      { step: 'nucleus', sizeM: nucleusM },
    ];
  }
  if (subject === 'water') {
    return [
      { step: 'grain', sizeM: Math.max(grainM, 1e-3) },
      { step: 'cell', sizeM: cellM },
      { step: 'molecule', sizeM: molecule.sizeM },
      { step: 'atom', sizeM: atomM },
      { step: 'nucleus', sizeM: nucleusM },
    ];
  }
  if (subject === 'air') {
    return [
      { step: 'grain', sizeM: Math.max(grainM, 1e-3) },
      { step: 'molecule', sizeM: molecule.sizeM },
      { step: 'atom', sizeM: atomM },
      { step: 'nucleus', sizeM: nucleusM },
    ];
  }
  return [
    { step: 'grain', sizeM: grainM },
    { step: 'fibre', sizeM: fibreM },
    { step: 'molecule', sizeM: molecule.sizeM },
    { step: 'atom', sizeM: atomM },
    { step: 'nucleus', sizeM: nucleusM },
  ];
}

export function stepForSize(profile: InwardProfile, sizeM: number): {
  readonly step: InwardStep;
  readonly nextStep?: InwardStep;
  readonly nominalSizeM: number;
} {
  const bounds = stepBoundaries(profile);
  if (sizeM < NUCLEUS_UPPER_M) {
    const last = bounds[bounds.length - 1]!;
    return { step: 'nucleus', nominalSizeM: last.sizeM };
  }
  if (sizeM < ATOM_UPPER_M) {
    const atomEntry = bounds.find(b => b.step === 'atom') ?? bounds[bounds.length - 2]!;
    return { step: 'atom', nextStep: 'nucleus', nominalSizeM: atomEntry.sizeM };
  }
  const molEntry = bounds.find(b => b.step === 'molecule')!;
  if (sizeM < Math.max(molEntry.sizeM * 4, 2.5e-9)) {
    return { step: 'molecule', nextStep: 'atom', nominalSizeM: molEntry.sizeM };
  }
  for (let i = 0; i < bounds.length; i++) {
    const current = bounds[i]!;
    const next = bounds[i + 1];
    if (!next) return { step: current.step, nominalSizeM: current.sizeM };
    const cutM = Math.sqrt(current.sizeM * next.sizeM);
    if (sizeM >= cutM) {
      return { step: current.step, nextStep: next.step, nominalSizeM: current.sizeM };
    }
  }
  const last = bounds[bounds.length - 1]!;
  return { step: last.step, nominalSizeM: last.sizeM };
}

function structureFor(profile: InwardProfile, step: InwardStep): InwardStructure {
  switch (step) {
    case 'grain':
      return profile.subject === 'rock' || profile.subject === 'soil' ? 'grain' : 'pebble';
    case 'fibre':
      if (profile.subject === 'leaf') return 'organelle';
      if (profile.subject === 'rock' || profile.subject === 'metal' || profile.subject === 'ice') return 'crystal';
      return 'fibre';
    case 'cell':
      return profile.subject === 'water' ? 'microbe' : 'cell';
    case 'molecule':
      return 'molecule';
    case 'atom':
      return 'atom';
    case 'nucleus':
      return 'nucleus';
  }
}

function activeElementFor(profile: InwardProfile, segments: readonly InwardSegment[]): StuffElement {
  const atomSeg = segments.find(s => s.step === 'atom');
  if (atomSeg && profile.elementShares.length > 0) {
    const pick = profile.elementShares[atomSeg.index % profile.elementShares.length];
    if (pick) return pick.id as StuffElement;
  }
  return profile.primaryElement;
}

function activeGrainFor(profile: InwardProfile, segments: readonly InwardSegment[]): string {
  const grainSeg = segments.find(s => s.step === 'grain');
  if (grainSeg && profile.grainShares.length > 0) {
    const pick = profile.grainShares[grainSeg.index % profile.grainShares.length];
    if (pick) return pick.id;
  }
  return profile.grainShares[0]?.id ?? profile.stuffId;
}

function nameForStep(profile: InwardProfile, step: InwardStep, grainName: string, element: StuffElement): string {
  const phys = elementPhysics(element);
  switch (step) {
    case 'grain':
      if (profile.subject === 'leaf') return 'Leaf vein network and epidermis';
      if (profile.subject === 'water') return 'Water drop and suspended life';
      if (profile.subject === 'air') return 'Parcel of air';
      if (profile.subject === 'skin') return 'Surface tissue and pores';
      if (profile.subject === 'wood') return 'Wood grain and vascular bundles';
      if (profile.subject === 'alien') return `${profile.stuffId} outer structure`;
      return `${grainName} grain`;
    case 'cell':
      if (profile.subject === 'leaf') return 'Guard cell and mesophyll cell';
      if (profile.subject === 'water') return 'Microbe (bacterium, diatom or ciliate)';
      if (profile.subject === 'wood') return 'Plant wood cell and lumen';
      if (profile.subject === 'skin') return 'Epidermal cell';
      if (profile.subject === 'alien') return 'Living siloxane foam cell';
      return 'Micro-cell and pore space';
    case 'fibre':
      if (profile.subject === 'leaf') return 'Chloroplast grana and thylakoid membranes';
      if (profile.subject === 'wood') return 'Cellulose microfibrils';
      if (profile.subject === 'skin') return 'Collagen and keratin fibres';
      if (profile.subject === 'shell') return 'Nacre platelet and chitin matrix';
      if (profile.subject === 'metal') return `${grainName} metal crystallite lattice`;
      if (profile.subject === 'ice') return `${grainName} crystal planes`;
      if (profile.subject === 'alien') return 'Siloxane scroll leaves';
      return `${grainName} crystal cleavage ledges`;
    case 'molecule':
      return profile.molecule.name;
    case 'atom':
      return `${element} atom (Z = ${phys.atomicNumber})`;
    case 'nucleus':
      return `${element}-${phys.massNumber} nucleus (Z = ${phys.atomicNumber}, A = ${phys.massNumber})`;
  }
}

function massKgForStep(profile: InwardProfile, step: InwardStep, sizeM: number, element: StuffElement): number {
  if (step === 'atom' || step === 'nucleus') return atomMassKgOf(element);
  if (step === 'molecule') {
    const sumU = profile.molecule.elements.reduce((acc, el) => acc + elementPhysics(el).atomicMassU, 0);
    return Math.max(atomMassKgOf(element), sumU * 1.66053906660e-27);
  }
  const volumeM3 = (4 / 3) * Math.PI * (0.5 * sizeM) ** 3;
  const density = profile.medium === 'water' ? 1050 : profile.medium === 'air' ? 1.2 : profile.stuff.density.value;
  return Math.max(1e-26, volumeM3 * density);
}

function sharesForStep(profile: InwardProfile, step: InwardStep): readonly InwardShare[] {
  if (step === 'grain' || step === 'fibre') return profile.grainShares;
  if (step === 'cell' && profile.subject === 'water') {
    // source: marine/freshwater microbial community guild ratios (bacteria 78%, microalgae 18%, protists 4%)
    const total = profile.microbesPerMl;
    return total > 0
      ? [
          { id: 'bacteria', share: 0.78, sizeM: 1.2e-6 },
          { id: 'microalgae', share: 0.18, sizeM: 1.8e-5 },
          { id: 'protists', share: 0.04, sizeM: 8.0e-5 },
        ]
      : [{ id: 'water', share: 1, sizeM: 3.16e-10 }];
  }
  if (step === 'molecule') return atomicNumberShares(profile.elementShares);
  return profile.elementShares;
}

function lawForStep(profile: InwardProfile, step: InwardStep): string {
  switch (step) {
    case 'grain':
      return profile.subject === 'water'
        ? 'Microbial abundance from biosphere carbon production and water volume'
        : 'Mineral and tissue grain distribution from parent substance shares';
    case 'cell':
      return profile.subject === 'water'
        ? 'Stokes-Einstein Brownian motion and run-and-tumble motility at local warmth'
        : 'Biological cell geometry and organelle packing';
    case 'fibre':
      return profile.subject === 'leaf'
        ? 'Thylakoid membrane stacking (15.7 nm repeat) and photosystem II density'
        : 'Crystal lattice planes and structural fibre spacing from bonding regime';
    case 'molecule':
      return `Molecular bond geometry (${profile.molecule.formula}) from substance stoichiometry`;
    case 'atom':
      return 'Atomic electron cloud density and covalent/metallic radius by atomic number Z';
    case 'nucleus':
      return 'Nuclear charge distribution R = r0 A^(1/3) (drawn scheme, no optical instrument resolves this)';
  }
}

export function stepAt(
  profile: InwardProfile,
  sizeM: number,
  moment: Moment,
  segments: readonly InwardSegment[] = [],
): Result<InwardStepReading, AnswerFault> {
  if (!Number.isFinite(sizeM) || !(sizeM > 0)) {
    return failed({ kind: 'outside-law', law: 'inward', says: 'Give a positive finite scale size in metres' });
  }
  if (sizeM < MIN_SIZE_M) {
    return failed({ kind: 'part-not-in-yet', what: 'sub-nucleon structure below 1 fm (1e-15 m)' });
  }
  const chosen = stepForSize(profile, sizeM);
  const step = segments.length > 0 ? segments[segments.length - 1]!.step : chosen.step;
  const activeSegments = segments.length > 0 ? segments : [{ step, index: 0 }];
  const address = formatInwardAddress(profile.address, activeSegments);
  const grainName = activeGrainFor(profile, activeSegments);
  const element = activeElementFor(profile, activeSegments);
  const phys = elementPhysics(element);
  const structure = structureFor(profile, step);
  const seed = seedForInward(profile.seed, address);
  const massKg = massKgForStep(profile, step, sizeM, element);
  const swimmerKind = profile.subject === 'water' && step === 'cell' && profile.microbesPerMl > 0
    ? (activeSegments[activeSegments.length - 1]!.index % 3 === 0 ? 'rod' : activeSegments[activeSegments.length - 1]!.index % 3 === 1 ? 'whip' : 'ciliate')
    : undefined;
  const motion = inwardMotionAt({
    seed,
    moment,
    radiusM: 0.5 * sizeM,
    massKg,
    temperatureK: profile.temperatureK,
    medium: profile.medium,
    soundSpeedMS: profile.stuff.sound.speedMps.value,
    densityKgM3: profile.stuff.density.value,
    ...swimmerKind && { swimmerKind },
  });
  const eye = eyeForScale(sizeM, profile.subject);
  const errorM = 0.05 * sizeM;
  const parentOffsetM = profile.solid && step !== 'atom' && step !== 'nucleus' ? errorM : 0;
  const shares = sharesForStep(profile, step);
  const nextIdx = profile.stepsOrder.indexOf(step);
  const nextStep = nextIdx >= 0 && nextIdx + 1 < profile.stepsOrder.length ? profile.stepsOrder[nextIdx + 1] : undefined;

  return succeeded({
    step,
    address,
    sizeM,
    errorM,
    parentOffsetM,
    structure,
    subject: profile.subject,
    stuffId: profile.stuffId,
    name: nameForStep(profile, step, grainName, element),
    ...(step === 'molecule' || step === 'grain' || step === 'fibre') && { formula: profile.molecule.formula },
    ...(step === 'atom' || step === 'nucleus') && {
      element,
      atomicNumber: phys.atomicNumber,
      massNumber: phys.massNumber,
    },
    temperatureK: profile.temperatureK,
    eye,
    motion,
    shares,
    ...profile.subject === 'water' && { microbesPerMl: profile.microbesPerMl },
    cause: profile.cause,
    law: lawForStep(profile, step),
    ...nextStep && { nextStep },
  });
}

export function childrenOf(
  profile: InwardProfile,
  inwardAddress: string,
  moment: Moment,
): Result<readonly InwardChild[], AnswerFault> {
  const parsed = splitInwardAddress(inwardAddress);
  if (!parsed.ok) {
    return failed({ kind: 'outside-law', law: 'inward', says: `Not a valid inward address: ${inwardAddress}` });
  }
  const parentSegments = parsed.value.segments;
  const parentStep = parentSegments.length > 0 ? parentSegments[parentSegments.length - 1]!.step : undefined;
  const nextStep: InwardStep | undefined = !parentStep
    ? profile.stepsOrder[0]
    : profile.stepsOrder[profile.stepsOrder.indexOf(parentStep) + 1];
  if (!nextStep) return succeeded([]);

  const bounds = stepBoundaries(profile);
  const stepBound = bounds.find(b => b.step === nextStep);
  const baseSizeM = stepBound ? stepBound.sizeM : 1e-10;
  const parentBound = parentStep ? bounds.find(b => b.step === parentStep) : undefined;
  const parentSizeM = parentBound ? parentBound.sizeM : baseSizeM * 10;

  const rawItems = nextStep === 'grain'
    ? profile.grainShares
    : nextStep === 'atom' || nextStep === 'nucleus'
      ? profile.elementShares
      : nextStep === 'molecule'
        ? atomicNumberShares(profile.elementShares)
        : sharesForStep(profile, nextStep);

  const items = rawItems.length > 0 ? normalizeShares(rawItems) : [{ id: profile.stuffId, share: 1 }];
  const structure = structureFor(profile, nextStep);
  const out: InwardChild[] = items.map((item, index) => {
    const segs: readonly InwardSegment[] = [...parentSegments, { step: nextStep, index }];
    const address = formatInwardAddress(profile.address, segs);
    const seed = seedForInward(profile.seed, address);
    const sizeScale = nextStep === 'atom' || nextStep === 'nucleus'
      ? 1
      : 0.8 + 0.4 * u01(seed, 1);
    const childSizeM = nextStep === 'atom'
      ? elementPhysics(item.id as StuffElement).radiusM * 2
      : nextStep === 'nucleus'
        ? elementPhysics(item.id as StuffElement).nuclearRadiusM * 2
        : (item.sizeM ?? baseSizeM) * sizeScale;
    const positionM: readonly [number, number, number] = [
      (u01(seed, 2) - 0.5) * parentSizeM * 0.7,
      (u01(seed, 3) - 0.5) * parentSizeM * 0.7,
      (u01(seed, 4) - 0.5) * parentSizeM * 0.7,
    ];
    const element = (nextStep === 'atom' || nextStep === 'nucleus')
      ? item.id as StuffElement
      : activeElementFor(profile, segs);
    const massKg = massKgForStep(profile, nextStep, childSizeM, element);
    const swimmerKind = profile.subject === 'water' && nextStep === 'cell' && profile.microbesPerMl > 0
      ? (index % 3 === 0 ? 'rod' : index % 3 === 1 ? 'whip' : 'ciliate')
      : undefined;
    const motion = inwardMotionAt({
      seed,
      moment,
      radiusM: 0.5 * childSizeM,
      massKg,
      temperatureK: profile.temperatureK,
      medium: profile.medium,
      soundSpeedMS: profile.stuff.sound.speedMps.value,
      densityKgM3: profile.stuff.density.value,
      ...swimmerKind && { swimmerKind },
    });
    return {
      address,
      step: nextStep,
      structure,
      kind: item.id,
      sizeM: childSizeM,
      errorM: 0.05 * childSizeM,
      share: item.share,
      positionM,
      motion,
    };
  });
  return succeeded(out);
}

export function resolveInwardAddress(
  profile: InwardProfile,
  inwardAddress: string,
  moment: Moment,
): Result<InwardStepReading, AnswerFault> {
  const parsed = splitInwardAddress(inwardAddress);
  if (!parsed.ok) {
    return failed({ kind: 'outside-law', law: 'inward', says: `Not a valid inward address: ${inwardAddress}` });
  }
  const { segments } = parsed.value;
  if (!segments.length) {
    return stepAt(profile, profile.grainM, moment, []);
  }
  const last = segments[segments.length - 1]!;
  const bounds = stepBoundaries(profile);
  const found = bounds.find(b => b.step === last.step);
  const element = activeElementFor(profile, segments);
  const sizeM = last.step === 'atom'
    ? elementPhysics(element).radiusM * 2
    : last.step === 'nucleus'
      ? elementPhysics(element).nuclearRadiusM * 2
      : (found?.sizeM ?? profile.grainM);
  return stepAt(profile, sizeM, moment, segments);
}

export function walkLadder(
  profile: InwardProfile,
  fromSizeM: number,
  toSizeM: number,
  moment: Moment,
  requestedCount?: number,
): Result<InwardWalk, AnswerFault> {
  if (!Number.isFinite(fromSizeM) || !Number.isFinite(toSizeM) || !(fromSizeM > 0) || !(toSizeM > 0)) {
    return failed({ kind: 'outside-law', law: 'inward', says: 'Give positive finite start and end sizes in metres' });
  }
  if (fromSizeM < MIN_SIZE_M || toSizeM < MIN_SIZE_M) {
    return failed({ kind: 'part-not-in-yet', what: 'sub-nucleon structure below 1 fm (1e-15 m)' });
  }
  const ratio = Math.max(fromSizeM / toSizeM, toSizeM / fromSizeM);
  const naturalCount = Math.max(2, Math.ceil(Math.log(ratio) / Math.log(STEP)) + 1);
  const count = requestedCount !== undefined
    ? Math.max(2, Math.min(512, Math.round(requestedCount)))
    : Math.min(256, naturalCount);

  const steps: InwardStepReading[] = [];
  const logFrom = Math.log(fromSizeM);
  const logTo = Math.log(toSizeM);
  const activeChain: InwardSegment[] = [];

  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : i / (count - 1);
    const sizeM = Math.exp(logFrom + (logTo - logFrom) * u);
    const chosen = stepForSize(profile, sizeM);
    const stepPos = profile.stepsOrder.indexOf(chosen.step);
    while (activeChain.length > 0 && profile.stepsOrder.indexOf(activeChain[activeChain.length - 1]!.step) > stepPos) {
      activeChain.pop();
    }
    if (!activeChain.length || activeChain[activeChain.length - 1]!.step !== chosen.step) {
      const targetIndex = chosen.step === 'atom' || chosen.step === 'nucleus'
        ? Math.max(0, profile.elementShares.findIndex(e => e.id === profile.primaryElement))
        : 0;
      activeChain.push({ step: chosen.step, index: targetIndex });
    }
    const reading = stepAt(profile, sizeM, moment, [...activeChain]);
    if (!reading.ok) return reading;
    steps.push(reading.value);
  }

  const grainChildren = childrenOf(profile, profile.address, moment);
  if (!grainChildren.ok) return grainChildren;
  const grainShareSum = grainChildren.value.reduce((sum, c) => sum + c.share, 0);
  const elementShareSum = profile.elementShares.reduce((sum, e) => sum + e.share, 0);
  let maxShareDelta = Math.abs(grainShareSum - 1);
  for (const grain of profile.grainShares) {
    const child = grainChildren.value.find(c => c.kind === grain.id);
    maxShareDelta = Math.max(maxShareDelta, Math.abs((child?.share ?? 0) - grain.share));
  }
  maxShareDelta = Math.max(maxShareDelta, Math.abs(elementShareSum - 1));

  const conserved: InwardConservation = { grainShareSum, elementShareSum, maxShareDelta };
  return succeeded({
    originAddress: profile.address,
    subject: profile.subject,
    stuffId: profile.stuffId,
    steps,
    conserved,
  });
}

export function explainInwardStep(reading: InwardStepReading): string {
  const sizeText = reading.sizeM >= 1e-3
    ? `${(reading.sizeM * 1e3).toPrecision(3)} mm`
    : reading.sizeM >= 1e-6
      ? `${(reading.sizeM * 1e6).toPrecision(3)} um`
      : reading.sizeM >= 1e-9
        ? `${(reading.sizeM * 1e9).toPrecision(3)} nm`
        : reading.sizeM >= 1e-12
          ? `${(reading.sizeM * 1e12).toPrecision(3)} pm`
          : `${(reading.sizeM * 1e15).toPrecision(3)} fm`;
  const motionText = reading.motion.diffusionM2S > 0
    ? `D = ${reading.motion.diffusionM2S.toExponential(2)} m2/s at ${reading.temperatureK.toFixed(1)} K`
    : `u_rms = ${(reading.motion.vibrationAmplitudeM * 1e12).toPrecision(3)} pm at ${reading.temperatureK.toFixed(1)} K`;
  const schemeNote = reading.eye.schematic ? ' (drawn scheme: no optical or electron instrument sees this)' : '';
  return `${reading.step} (${reading.name}) at ${sizeText} via ${reading.eye.label}${schemeNote}; ${motionText}. Law: ${reading.law}. Cause: ${reading.cause}.`;
}
