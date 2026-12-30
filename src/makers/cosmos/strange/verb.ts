import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Common } from '../../../universe/common';
import type { Body, StarSystem } from '../../../universe/systems/record';
import type { Moment } from '../../../universe/time/clock';
import { availableStrangeWorlds, strangeWorldById, STRANGE_WORLDS } from './catalogue';
import { buildWorldReading, readStrangeFromFaces } from './face';
import type { StrangeFault, StrangeWorldReading } from './record';
import { solveFigure, walkSurface } from './shape';

export type StrangeVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface StrangeVerbAsk {
  readonly seed: number; readonly how: Common; readonly moment: Moment;
  readonly address: string | null; readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>; readonly take: Take;
  readonly bodies?: readonly Body[]; readonly system?: StarSystem;
}

function strangeFaultToVerb(fault: StrangeFault): StrangeVerbFault {
  switch (fault.kind) {
    case 'unknown-world':
      return { kind: 'usage', say: `Unknown strange world kind '${fault.id}'. Run strange list.` };
    case 'imagined-disabled':
      return { kind: 'usage', say: `'${fault.id}' is an imagined land and is off by default. Enable ${fault.setting} or pass --allowimagined.` };
    case 'invalid-direction':
      return { kind: 'usage', say: `Invalid direction [${fault.direction.join(', ')}].` };
    case 'invalid-parameter':
      return { kind: 'usage', say: `${fault.field} (${fault.value}): ${fault.says}` };
    case 'part-not-in-yet':
      return { kind: 'part-not-in-yet', what: fault.what };
    default:
      return unhandled(fault);
  }
}

function imaginedStrengthOf(ask: StrangeVerbAsk): number {
  const fromSetting = Math.max(
    ask.how.systems?.['strange-body.imaginedLand'] ?? 0,
    ask.how.systems?.['planet.imaginedLand'] ?? 0,
  );
  if (ask.flags.allowimagined) return Math.max(fromSetting, 1);
  return fromSetting;
}

function looksLikeAddress(text: string): boolean {
  return text.includes('>') || text.includes('/');
}

async function resolveReading(
  ask: StrangeVerbAsk,
  target: string | undefined,
): Promise<Result<StrangeWorldReading, StrangeVerbFault>> {
  const imagined = imaginedStrengthOf(ask);
  if (target && !looksLikeAddress(target)) {
    const found = strangeWorldById(target, imagined);
    if (!found.ok) return failed(strangeFaultToVerb(found.error));
    return succeeded(buildWorldReading(found.value));
  }
  const address = target ?? ask.address;
  if (!address) {
    return failed({ kind: 'usage', say: 'Give a strange world kind (strange list) or visit a planet address.' } as const);
  }
  const body = ask.bodies?.find(b => address.endsWith('>' + b.id));
  return readStrangeFromFaces({ address, moment: ask.moment }, ask.seed, ask.take, {
    system: ask.system,
    body,
    imaginedLand: imagined,
  });
}

export async function strangeVerb(ask: StrangeVerbAsk): Promise<Result<object, StrangeVerbFault>> {
  const [action = 'list', ...rest] = ask.args;
  const imagined = imaginedStrengthOf(ask);

  if (action === 'list') {
    const listed = availableStrangeWorlds(imagined);
    return succeeded({
      count: listed.length,
      totalRecords: STRANGE_WORLDS.length,
      imaginedEnabled: imagined > 0,
      units: { radiusM: 'm', pressurePa: 'Pa', surfaceTempK: 'K', gravityMS2: 'm/s2' },
      worlds: listed.map(w => {
        const reading = buildWorldReading(w);
        return {
          id: w.id,
          name: w.name,
          chemistry: w.chemistry,
          figure: reading.figure.kind,
          orbitKind: w.orbitKind,
          story: w.story,
          weather: w.weather,
          imagined: w.imagined,
          radiusM: w.shape.meanRadiusM,
          pressurePa: w.atmosphere.pressurePa,
          surfaceTempK: w.atmosphere.surfaceTempK,
          gravityMS2: reading.meanGravityMS2,
          why: reading.why,
        };
      }),
    });
  }

  if (action === 'world') {
    const reading = await resolveReading(ask, rest[0]);
    if (!reading.ok) return reading;
    return succeeded({
      units: {
        radiusM: 'm',
        massKg: 'kg',
        meanGravityMS2: 'm/s2',
        escapeSpeedMS: 'm/s',
        airDensityKgM3: 'kg/m3',
        scaleHeightM: 'm',
        dayNightWindMS: 'm/s',
        metalFrostAltitudeM: 'm',
        virgaFloorM: 'm',
        crumblingRateKgS: 'kg/s',
      },
      ...reading.value,
    });
  }

  if (action === 'why') {
    const reading = await resolveReading(ask, rest[0]);
    if (!reading.ok) return reading;
    return succeeded({
      id: reading.value.record.id,
      name: reading.value.record.name,
      cause: reading.value.record.cause,
      chemistry: reading.value.record.chemistry,
      figure: reading.value.figure.kind,
      story: reading.value.record.story,
      weather: reading.value.record.weather,
      imagined: reading.value.record.imagined,
      why: reading.value.why,
      facesUsed: reading.value.facesUsed,
      missing: reading.value.missing,
    });
  }

  if (action === 'walk') {
    const target = rest[0] ?? 'tidal-egg';
    const reading = await resolveReading(ask, target);
    if (!reading.ok) return reading;
    const lat0 = rest[1] !== undefined ? Number(rest[1]) : 85;
    const lon0 = rest[2] !== undefined ? Number(rest[2]) : 0;
    const lat1 = rest[3] !== undefined ? Number(rest[3]) : 0;
    const lon1 = rest[4] !== undefined ? Number(rest[4]) : 0;
    const stepCount = ask.flags.walksteps ? Number(ask.flags.walksteps) : 16;
    if (![lat0, lon0, lat1, lon1].every(Number.isFinite)) {
      return failed({ kind: 'usage', say: 'Give finite start and end coordinates: strange walk KIND [LAT0 LON0 LAT1 LON1].' });
    }
    const walk = walkSurface(reading.value.record, lat0, lon0, lat1, lon1, stepCount);
    if (!walk.ok) return failed(strangeFaultToVerb(walk.error));
    return succeeded({
      units: {
        distanceM: 'm',
        radiusM: 'm',
        effectiveGravityMS2: 'm/s2',
        plumbTiltDeg: 'deg',
        walkingGradePct: '%',
        seaLevelOffsetM: 'm',
        localPressurePa: 'Pa',
        localTempK: 'K',
      },
      ...walk.value,
    });
  }

  if (action === 'check') {
    const checks = STRANGE_WORLDS.map(w => {
      const figure = solveFigure(w.shape);
      const reading = buildWorldReading(w);
      return {
        id: w.id,
        figure: figure.kind,
        flattening: figure.flattening,
        whyCount: reading.why.length,
        imagined: w.imagined,
        ok: reading.why.length === 3 && reading.meanGravityMS2 > 0 && figure.axisXM > 0,
      };
    });
    return succeeded({
      count: checks.length,
      allOk: checks.every(c => c.ok),
      nonSphericalCount: checks.filter(c => c.figure !== 'sphere').length,
      imaginedCount: checks.filter(c => c.imagined).length,
      checks,
    });
  }

  return failed({ kind: 'usage', say: 'Use strange list | world [KIND|ADDRESS] | walk [KIND|ADDRESS] [LAT0 LON0 LAT1 LON1] | why [KIND|ADDRESS] | check' });
}
