import { gravityM3KgS2, solarLuminosityW, solarRadiusM } from '../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import { places } from '../../../universe/systems/orbits/orbit';
import {
  AU,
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
import { stellarWindAt, worldBubbleOf, type WindStarInput } from './wind';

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
  readonly moons: readonly MoonCouplingInput[];
} {
  const insideInput = insideInputFromBody(system, body);
  const where = places(system, moment);
  const bodyPos: Vector3 = where.get(body.id) ?? [AU, 0, 0];
  const systemSuns = stars(system).filter(s => s.temperature > 0);
  const leadSun = systemSuns.length > 0
    ? systemSuns.reduce((a, b) => (luminosity(b) > luminosity(a) ? b : a))
    : null;
  const sunPos: Vector3 = leadSun ? (where.get(leadSun.id) ?? [0, 0, 0]) : [0, 0, 0];

  const dx = bodyPos[0] - sunPos[0];
  const dy = bodyPos[1] - sunPos[1];
  const dz = bodyPos[2] - sunPos[2];
  const dist = Math.hypot(dx, dy, dz);
  const vectorFromStarM: Vector3 = dist > 1 ? [dx, dy, dz] : [AU, 0, 0];
  const starDirectionFromBody: Vector3 = dist > 1 ? [-dx / dist, -dy / dist, -dz / dist] : [-1, 0, 0];

  let windStar: WindStarInput | null = null;
  if (leadSun && body.id !== leadSun.id) {
    const sunInside = solveInside(insideInputFromBody(system, leadSun));
    const flareActivity = sunInside.ok ? starActivityAt(sunInside.value, moment).flareActivity : 1;
    windStar = {
      seed: system.spec.seed,
      luminosityW: systemSuns.reduce((sum, s) => sum + luminosity(s), 0),
      ageGyr: system.spec.age,
      rotationPeriodS: Math.abs(leadSun.day) || 25.4 * 86400,
      radiusM: leadSun.radius,
      flareActivity,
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

  return { insideInput, windStar, vectorFromStarM, starDirectionFromBody, moons };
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
      readonly bubble: WorldBubble;
      readonly oval: AuroralOval;
      readonly belts: RadiationBeltModel;
      readonly loss: AtmosphericWindLoss;
      readonly footprints: readonly MoonFootprint[];
    };

export function solveBodyEnvironment(
  system: StarSystem,
  bodyId: string,
  moment: Moment = 0n,
): Result<BodyEnvironment, FieldFault> {
  const body = bodyOf(system, bodyId);
  if (!body) {
    return failed({
      kind: 'inside-fault',
      fault: { kind: 'non-positive-mass', massKg: 0 },
    });
  }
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
  const wind = ctx.windStar
    ? stellarWindAt(ctx.windStar, ctx.vectorFromStarM, moment)
    : stellarWindAt(
        { seed: system.spec.seed, luminosityW: solarLuminosityW, ageGyr: system.spec.age, rotationPeriodS: 25.4 * 86400, radiusM: solarRadiusM },
        [AU, 0, 0],
        moment,
      );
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
  const airSpecies = body.make === 'giant' || body.make === 'neptune'
    ? 'hydrogen'
    : body.make === 'sea'
      ? 'air'
      : 'carbon dioxide';
  const oval = auroralOvalOf(field, wind, bubble, airSpecies, footprints);
  const belts = radiationBeltsOf(field, bubble, footprints);
  const loss = airLossToWind(ctx.insideInput, field, wind, bubble);

  return succeeded({
    kind: 'world',
    inside: inside.value,
    field,
    wind,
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
