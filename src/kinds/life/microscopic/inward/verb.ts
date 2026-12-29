import { failed, succeeded, type Result } from '../../../../core/result';
import type { AnswerFault, Take } from '../../../../universe/address/faces';
import type { Common } from '../../../../universe/common';
import type { Moment } from '../../../../universe/time/clock';
import type { InwardSubject } from '../gives';
import { seedForInward } from './address';
import { buildInwardProfile, defaultStuffIdForSubject, resolveStuff, subjectForStuff } from './chemistry';
import { childrenOf, explainInwardStep, resolveInwardAddress, stepAt, walkLadder } from './ladder';

export type InwardVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface InwardVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
}

export interface InwardDoctorAsk {
  readonly address: string | null;
}

export interface InwardDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

const VALID_SUBJECTS: readonly InwardSubject[] = ['rock', 'soil', 'water', 'leaf', 'wood', 'skin', 'shell', 'metal', 'ice', 'air', 'alien'];
const isSubject = (value: string): value is InwardSubject => VALID_SUBJECTS.includes(value as InwardSubject);

function directionFromLatLon(latDeg: number, lonDeg: number): [number, number, number] {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(lat)];
}

function numberFlag(flags: Readonly<Record<string, string>>, name: string): number | undefined {
  const raw = flags[name];
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export function inwardDoctor({ address }: InwardDoctorAsk): InwardDoctorLine {
  return address
    ? { of: 'inward', state: 'healthy', says: `Inward ladder ready at ${address}`, next: 'inward proof' }
    : { of: 'inward', state: 'late', says: 'No place selected; inspect any substance directly or run the leaf-to-atom proof.', next: 'inward proof' };
}

export async function inwardVerb(ask: InwardVerbAsk): Promise<Result<unknown, InwardVerbFault>> {
  const action = ask.args[0] ?? 'step';
  if (!['step', 'walk', 'children', 'why', 'proof'].includes(action)) {
    return failed({ kind: 'usage', say: `Unknown inward action '${action}'. Use step, walk, children, why or proof.` });
  }

  const targetAddress = ask.flags.address ?? ask.address;
  const subjectFlag = ask.flags.subject;
  const materialFlag = ask.flags.material;
  const warmthFlag = numberFlag(ask.flags, 'warmth');
  const scaleFlag = numberFlag(ask.flags, 'scale');
  const latFlag = numberFlag(ask.flags, 'lat');
  const lonFlag = numberFlag(ask.flags, 'lon');

  if (warmthFlag !== undefined && !(warmthFlag > 0)) {
    return failed({ kind: 'usage', say: 'Give --warmth as a positive temperature in kelvin' });
  }
  if (scaleFlag !== undefined && !(scaleFlag > 0)) {
    return failed({ kind: 'usage', say: 'Give --scale as a positive size in metres' });
  }
  if (subjectFlag !== undefined && !isSubject(subjectFlag)) {
    return failed({ kind: 'usage', say: `Unknown --subject '${subjectFlag}'. Choose one of: ${VALID_SUBJECTS.join(', ')}` });
  }

  if (action === 'proof') {
    const place = targetAddress ?? '10/273/448/247/0>8/12/3/0/17>A1>thing leaf-0';
    const stuff = resolveStuff('oak leaf', place);
    if (!stuff.ok) return stuff;
    const temperatureK = warmthFlag ?? 293;
    const profile = buildInwardProfile({
      address: place,
      seed: seedForInward(ask.seed, place),
      subject: 'leaf',
      stuffId: 'oak leaf',
      stuff: stuff.value,
      temperatureK,
      cause: 'Leaf-to-atom proof: oak leaf chlorophyll a to Mg atom and Mg-24 nucleus',
    });
    const down = walkLadder(profile, 0.1, 1.7e-14, ask.moment);
    if (!down.ok) return down;
    const atomStep = down.value.steps.find(s => s.step === 'atom');
    const directAtom = atomStep ? resolveInwardAddress(profile, atomStep.address, ask.moment) : undefined;
    return succeeded({
      proof: 'leaf-to-atom',
      address: place,
      temperatureK,
      fromM: 0.1,
      toM: 1.7e-14,
      stepCount: down.value.steps.length,
      stepsVisited: [...new Set(down.value.steps.map(s => s.step))],
      eyesUsed: [...new Set(down.value.steps.map(s => s.eye.eye))],
      conserved: down.value.conserved,
      atomAddress: atomStep?.address,
      atomElement: atomStep?.element,
      atomSchematic: atomStep?.eye.schematic ?? false,
      directMatchesWalk: directAtom?.ok ? directAtom.value.element === atomStep?.element && directAtom.value.address === atomStep?.address : false,
      steps: down.value.steps,
    });
  }

  if (!materialFlag && !subjectFlag && targetAddress) {
    const face = await ask.take('inward');
    if (face.ok) {
      const opened = await face.value.of({ address: targetAddress, moment: ask.moment });
      if (opened.ok) {
        if (action === 'children') {
          const where = ask.args[1] ?? targetAddress;
          return opened.value.children(where);
        }
        if (action === 'walk') {
          const fromM = Number(ask.args[1] ?? scaleFlag ?? 0.1);
          const toM = Number(ask.args[2] ?? 1.7e-14);
          return opened.value.walk(fromM, toM);
        }
        const sizeM = Number(ask.args[1] ?? scaleFlag ?? 1e-6);
        if (action === 'why') return opened.value.why(sizeM);
        if (latFlag !== undefined && lonFlag !== undefined) {
          return opened.value.at({ direction: directionFromLatLon(latFlag, lonFlag), cellM: sizeM });
        }
        return opened.value.step(sizeM);
      }
      if (opened.error.kind !== 'nothing-there') return opened;
    } else if (face.error.kind !== 'not-in-yet') {
      return face;
    }
  }

  const subject: InwardSubject = subjectFlag ?? (materialFlag ? 'rock' : 'leaf');
  if (subject === 'alien' && !(ask.how.imagined > 0)) {
    return failed({ kind: 'off', face: 'inward', giver: 'imagined' });
  }
  const stuffId = materialFlag ?? defaultStuffIdForSubject(subject);
  const place = targetAddress ?? `10/273/448/247/0>8/12/3/0/17>A1>thing ${subject}-0`;
  const stuff = resolveStuff(stuffId, place);
  if (!stuff.ok) return stuff;
  const resolvedSubject = subjectFlag ?? subjectForStuff(stuff.value);
  if (resolvedSubject === 'alien' && !(ask.how.imagined > 0)) {
    return failed({ kind: 'off', face: 'inward', giver: 'imagined' });
  }

  const profile = buildInwardProfile({
    address: place,
    seed: seedForInward(ask.seed, place),
    subject: resolvedSubject,
    stuffId,
    stuff: stuff.value,
    temperatureK: warmthFlag ?? 293,
    cause: `direct inward inspection of ${stuffId}`,
  });

  if (action === 'children') {
    const where = ask.args[1] ?? place;
    return childrenOf(profile, where, ask.moment);
  }
  if (action === 'walk') {
    const fromM = Number(ask.args[1] ?? scaleFlag ?? 0.1);
    const toM = Number(ask.args[2] ?? 1.7e-14);
    return walkLadder(profile, fromM, toM, ask.moment);
  }
  const sizeM = Number(ask.args[1] ?? scaleFlag ?? 1e-6);
  const reading = stepAt(profile, sizeM, ask.moment);
  if (!reading.ok) return reading;
  return action === 'why' ? succeeded(explainInwardStep(reading.value)) : reading;
}
