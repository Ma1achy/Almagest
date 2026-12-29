import { gravityM3KgS2 } from '../../../core/physics/constants';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { len, scale, sub, unit } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { places } from '../../../universe/systems/orbits/orbit';
import { auroralAirOf } from './air';
import {
  bodyOf,
  luminosity,
  stars,
  type Body,
  type StarSystem,
} from '../../../universe/systems/record';
import type { InsideProfile } from '../interiors/records';
import { insideInputFromBody, solveInside, type InsideBodyInput } from '../interiors/face';
import { auroralOvalOf } from './aurora';
import { computeMoonFootprints, radiationBeltsOf } from './belts';
import { buildFieldModel } from './dynamo';
import { airLossToWind } from './loss';
import type {
  AtmosphericWindLoss,
  AuroralOval,
  FieldContext,
  FieldFault,
  FieldLevel,
  FieldLine,
  FieldLineTraceOptions,
  FieldModel,
  FieldSample,
  MoonCouplingInput,
  MoonFootprint,
  RadiationBeltModel,
  StarActivitySummary,
  StellarWindSample,
  WorldBubble,
} from './records';
import { fieldAtPoint, fieldOnGround } from './sample';
import { starActivityAt } from './star/surface';
import { traceFieldLine } from './trace';
import { noStellarWind, stellarWindAt, worldBubbleOf, type WindStarInput } from './wind';

export function solveField(
  input: InsideBodyInput,
  moment: Moment = 0n,
  context: FieldContext = {},
): Result<FieldModel, FieldFault> {
  const inside = solveInside(input);
  if (!inside.ok) return failed({ kind: 'inside-fault', fault: inside.error });
  return succeeded(buildFieldModel(inside.value, moment, context));
}

export function surfaceFieldSampleAt(
  profile: InsideProfile,
  moment: Moment,
  direction?: Vector3,
): FieldSample | null {
  const sample = fieldOnGround(buildFieldModel(profile, moment), direction ?? [0, 0, 1]);
  return sample.ok ? sample.value : null;
}

export function fieldAndLineAt(
  model: FieldModel,
  pointM: Vector3,
  options: FieldLineTraceOptions = {},
): Result<{ readonly sample: FieldSample; readonly line: FieldLine }, FieldFault> {
  const level: FieldLevel = options.level ?? 'all-poles';
  const sample = fieldAtPoint(model, pointM, level);
  if (!sample.ok) return sample;
  const line = traceFieldLine(model, pointM, options);
  if (!line.ok) return line;
  return succeeded({ sample: sample.value, line: line.value });
}

export function fieldSystemContextOf(
  system: StarSystem,
  body: Body,
  moment: Moment = 0n,
): {
  readonly insideInput: InsideBodyInput;
  readonly windStar: WindStarInput | null;
  readonly vectorFromStarM: Vector3;
  readonly starDirectionFromBody: Vector3;
  readonly insolationWm2: number;
  readonly moons: readonly MoonCouplingInput[];
} {
  const insideInput = insideInputFromBody(system, body);
  const where = places(system, moment);
  const bodyPos = where.get(body.id)!;
  const lit = stars(system).filter(star => star.id !== body.id && star.temperature > 0).map(star => {
    const offsetM = sub(bodyPos, where.get(star.id)!);
    const powerW = luminosity(star);
    const fluxWm2 = irradianceWm2(powerW, Math.max(star.radius, len(offsetM)));
    return { star, offsetM, powerW, fluxWm2 };
  });
  const insolationWm2 = lit.reduce((sum, star) => sum + star.fluxWm2, 0);
  const lead = lit.reduce<(typeof lit)[number] | undefined>(
    (strongest, star) => !strongest || star.fluxWm2 > strongest.fluxWm2 ? star : strongest, undefined,
  );
  const vectorFromStarM: Vector3 = lead?.offsetM ?? [0, 0, 0];
  const starDirectionFromBody = scale(unit(vectorFromStarM), -1);

  let windStar: WindStarInput | null = null;
  if (lead) {
    const sunInput = insideInputFromBody(system, lead.star);
    const sunInside = solveInside(sunInput);
    windStar = {
      seed: sunInput.seed, luminosityW: lead.powerW, ageGyr: sunInput.ageGyr,
      rotationPeriodS: sunInput.spinPeriodS, radiusM: lead.star.radius,
      ...sunInside.ok && { flareActivity: starActivityAt(sunInside.value, moment).flareActivity },
    };
  }

  const childMoons = system.bodies.filter(m => m.kind === 'moon' && m.about === body.id);
  const moons: MoonCouplingInput[] = childMoons.map(m => {
    const mPos = where.get(m.id);
    const relPos: Vector3 = mPos
      ? [mPos[0] - bodyPos[0], mPos[1] - bodyPos[1], mPos[2] - bodyPos[2]]
      : [m.orbit?.a ?? body.radius * 6, 0, 0];
    const orbR = Math.max(body.radius * 1.2, Math.hypot(relPos[0], relPos[1], relPos[2]));
    const orbSpeed = Math.sqrt((gravityM3KgS2 * (body.mass + m.mass)) / orbR);
    const mInside = solveInside(insideInputFromBody(system, m));
    const volcanicOutgassingKgS = mInside.ok ? mInside.value.heat.volcanicFluxKm3Yr * 2.5 : 0;
    const subsurfaceOcean = mInside.ok ? mInside.value.zones.some(z => z.matter === 'water-ocean') : false;
    return {
      id: m.id,
      name: m.name,
      radiusM: m.radius,
      positionM: relPos,
      orbitalSpeedMs: orbSpeed,
      volcanicOutgassingKgS,
      subsurfaceOcean,
    };
  });

  return { insideInput, windStar, vectorFromStarM, starDirectionFromBody, insolationWm2, moons };
}

export type BodyEnvironment =
  | {
      readonly kind: 'star';
      readonly inside: InsideProfile;
      readonly field: FieldModel;
      readonly activity: StarActivitySummary;
    }
  | {
      readonly kind: 'world';
      readonly inside: InsideProfile;
      readonly field: FieldModel;
      readonly wind: StellarWindSample;
      readonly insolationWm2: number;
      readonly bubble: WorldBubble;
      readonly oval: AuroralOval;
      readonly belts: RadiationBeltModel;
      readonly loss: AtmosphericWindLoss;
      readonly footprints: readonly MoonFootprint[];
    };

export function windInContext(
  context: Pick<ReturnType<typeof fieldSystemContextOf>, 'windStar' | 'vectorFromStarM'>,
  moment: Moment,
): StellarWindSample {
  return context.windStar
    ? stellarWindAt(context.windStar, context.vectorFromStarM, moment)
    : noStellarWind;
}

export function solveBodyEnvironment(
  system: StarSystem,
  bodyId: string,
  moment: Moment = 0n,
): Result<BodyEnvironment, FieldFault> {
  const body = bodyOf(system, bodyId);
  if (!body) return failed({ kind: 'unknown-body', bodyId });
  const ctx = fieldSystemContextOf(system, body, moment);
  const inside = solveInside(ctx.insideInput);
  if (!inside.ok) return failed({ kind: 'inside-fault', fault: inside.error });

  if (body.kind === 'star' || body.make === 'star' || body.make === 'hole' || body.gone) {
    const field = buildFieldModel(inside.value, moment);
    const activity = starActivityAt(inside.value, moment, field);
    return succeeded({
      kind: 'star',
      inside: inside.value,
      field,
      activity,
    });
  }

  const prelimField = buildFieldModel(inside.value, moment, {
    starDirection: ctx.starDirectionFromBody,
    moons: ctx.moons,
  });
  const wind = windInContext(ctx, moment);
  const prelimBubble = worldBubbleOf(prelimField, wind, body.air);
  const field = prelimBubble.shieldKind === 'magnetosphere'
    ? buildFieldModel(inside.value, moment, {
        starDirection: ctx.starDirectionFromBody,
        magnetopauseRadiusM: prelimBubble.magnetopauseRadiusM,
        moons: ctx.moons,
      })
    : prelimField;
  const bubble = worldBubbleOf(field, wind, body.air);
  const footprints = computeMoonFootprints(field, bubble, ctx.moons);
  const oval = auroralOvalOf(field, wind, bubble, auroralAirOf(body), footprints);
  const belts = radiationBeltsOf(field, bubble, footprints);
  const loss = airLossToWind(ctx.insideInput, field, wind, bubble, ctx.insolationWm2);

  return succeeded({
    kind: 'world',
    inside: inside.value,
    field,
    wind,
    insolationWm2: ctx.insolationWm2,
    bubble,
    oval,
    belts,
    loss,
    footprints,
  });
}

export * from './records';
export { auroralOvalOf } from './aurora';
export { computeMoonFootprints, radiationBeltsOf } from './belts';
export { buildFieldModel } from './dynamo';
export { airLossToWind, doseHandoffAtPlace } from './loss';
export { fieldAtPoint, fieldOnGround, normalizedDivergenceAt } from './sample';
export { starActivityAt, starSurfaceAt, traceStarFieldLine } from './star/surface';
export { traceFieldLine } from './trace';
export { stellarWindAt, worldBubbleOf, type WindStarInput } from './wind';
