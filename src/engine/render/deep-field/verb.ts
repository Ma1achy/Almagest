import { solarLuminosityW } from '../../../core/physics/constants';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { moment, seconds, steps, type Moment } from '../../../universe/time/clock';
import { AU, bodyOf, type StarSystem } from '../../../universe/systems/record';
import {
  airLossToWind,
  auroralOvalOf,
  buildFieldModel,
  computeMoonFootprints,
  doseHandoffAtPlace,
  fieldAtPoint,
  normalizedDivergenceAt,
  radiationBeltsOf,
  solveBodyEnvironment,
  starActivityAt,
  starSurfaceAt,
  stellarWindAt,
  traceFieldLine,
  worldBubbleOf,
  type FieldFault,
  type FieldLevel,
} from '../../../makers/cosmos/magnetism/face';
import {
  insideAtDepth,
  insideInputFromBody,
  SOLAR_SYSTEM_PRESETS,
  solarDistanceM,
  solveInside,
  type InsideBodyInput,
  type InsideFault,
} from '../../../makers/cosmos/interiors/face';
import type { DepthQueryOptions } from '../../../makers/cosmos/interiors/records';

export type DeepFieldVerbFault =
  | { readonly kind: 'unknown-action'; readonly action: string; readonly allowed: readonly string[] }
  | { readonly kind: 'unknown-target'; readonly target: string }
  | { readonly kind: 'bad-number'; readonly name: string; readonly text: string }
  | { readonly kind: 'inside-error'; readonly say: string; readonly fault: InsideFault }
  | { readonly kind: 'field-error'; readonly say: string; readonly fault: FieldFault };

export interface DeepFieldVerbContext {
  readonly system?: StarSystem | null;
  readonly targetBodyId?: string | null;
  readonly nowMoment?: Moment;
}

const ACTIONS = ['presets', 'inside', 'depth', 'field', 'line', 'wind', 'star'] as const;

export function describeInsideFault(fault: InsideFault): string {
  switch (fault.kind) {
    case 'non-positive-mass':
      return `Mass must be positive (got ${fault.massKg} kg)`;
    case 'non-positive-radius':
      return `Radius must be positive (got ${fault.radiusM} m)`;
    case 'negative-age':
      return `Age must be non-negative (got ${fault.ageGyr} Gyr)`;
    case 'negative-insolation':
      return `Insolation must be non-negative (got ${fault.insolationWm2} W/m²)`;
    case 'invalid-direction':
      return 'Choose a finite, nonzero direction';
    case 'material-not-in-yet':
      return `The interior of a ${fault.material}-dominated solid is not in yet`;
    case 'depth-outside-body':
      return `Depth ${fault.depthM} m lies outside radius ${fault.radiusM} m`;
    case 'non-finite-input':
      return `Parameter ${fault.parameter} must be finite (got ${fault.value})`;
    default:
      return unhandled(fault);
  }
}

export function describeFieldFault(fault: FieldFault): string {
  switch (fault.kind) {
    case 'unknown-body':
      return `No body ${fault.bodyId} here`;
    case 'inside-fault':
      return describeInsideFault(fault.fault);
    case 'point-inside-core':
      return `Point radius ${fault.radiusM} m is deeper than field source limit ${fault.minimumRadiusM} m`;
    case 'non-finite-point':
      return `Point [${fault.pointM.join(', ')}] must have finite coordinates`;
    case 'invalid-step-budget':
      return `Step budget must be an integer >= 4 (got ${fault.maxSteps})`;
    default:
      return unhandled(fault);
  }
}

function parseFinite(text: string | undefined, fallback: number, name: string): Result<number, DeepFieldVerbFault> {
  if (text === undefined) return succeeded(fallback);
  const v = Number(text);
  return Number.isFinite(v) ? succeeded(v) : failed({ kind: 'bad-number', name, text });
}

function directionAt(latitudeDeg: number, longitudeDeg: number): Vector3 {
  const latRad = latitudeDeg * Math.PI / 180;
  const lonRad = longitudeDeg * Math.PI / 180;
  return [Math.cos(latRad) * Math.cos(lonRad), Math.cos(latRad) * Math.sin(lonRad), Math.sin(latRad)];
}

function resolveTargetInput(
  targetWord: string | undefined,
  context: DeepFieldVerbContext,
): Result<{ readonly input: InsideBodyInput; readonly presetKey: string | null; readonly bodyId: string | null }, DeepFieldVerbFault> {
  const key = (targetWord ?? context.targetBodyId ?? 'earth').toLowerCase();
  if (Object.hasOwn(SOLAR_SYSTEM_PRESETS, key)) {
    return succeeded({ input: SOLAR_SYSTEM_PRESETS[key]!, presetKey: key, bodyId: null });
  }
  if (context.system) {
    const found = (targetWord ? bodyOf(context.system, targetWord) : undefined)
      ?? context.system.bodies.find(b => b.id.toLowerCase() === key || b.name.toLowerCase() === key)
      ?? (targetWord === undefined && context.targetBodyId ? bodyOf(context.system, context.targetBodyId) : undefined)
      ?? (targetWord === undefined ? context.system.bodies[0] : undefined);
    if (found) {
      return succeeded({
        input: insideInputFromBody(context.system, found),
        presetKey: null,
        bodyId: found.id,
      });
    }
  }
  return failed({ kind: 'unknown-target', target: targetWord ?? key });
}

function resolveMoment(
  flags: Readonly<Record<string, unknown>>,
  context: DeepFieldVerbContext,
): Result<Moment, DeepFieldVerbFault> {
  if (flags.at === undefined) return succeeded(context.nowMoment ?? 0n);
  const parsed = parseFinite(String(flags.at), 0, 'at');
  if (!parsed.ok) return parsed;
  return succeeded(moment(steps(parsed.value)));
}

export function askDeepField(
  args: readonly string[],
  flags: Readonly<Record<string, unknown>> = {},
  context: DeepFieldVerbContext = {},
): Result<Record<string, unknown>, DeepFieldVerbFault> {
  const action = (args[0] ?? 'presets').toLowerCase();
  if (!ACTIONS.some(a => a === action)) {
    return failed({ kind: 'unknown-action', action, allowed: ACTIONS });
  }

  if (action === 'presets') {
    return succeeded({
      presets: Object.keys(SOLAR_SYSTEM_PRESETS),
      actions: ACTIONS,
    });
  }

  const atMoment = resolveMoment(flags, context);
  if (!atMoment.ok) return atMoment;
  const target = resolveTargetInput(args[1], context);
  if (!target.ok) return target;

  const insideRes = solveInside(target.value.input);
  if (!insideRes.ok) {
    return failed({
      kind: 'inside-error',
      say: describeInsideFault(insideRes.error),
      fault: insideRes.error,
    });
  }
  const profile = insideRes.value;

  if (action === 'inside') {
    return succeeded({
      id: profile.id,
      bodyClass: profile.bodyClass,
      massKg: profile.massKg,
      ageGyr: profile.ageGyr,
      shape: profile.shape,
      heat: profile.heat,
      dynamo: profile.dynamo,
      zones: profile.zones.map(z => ({
        name: z.name,
        innerRadiusKm: z.innerRadiusM / 1e3,
        outerRadiusKm: z.outerRadiusM / 1e3,
        massShare: z.massShare,
        matter: z.matter,
        phase: z.phase,
        convection: z.convection,
        burning: z.burning,
        meanDensityKgM3: z.meanDensityKgM3,
      })),
    });
  }

  if (action === 'depth') {
    const depthKm = parseFinite(args[2], 0, 'depthKm');
    if (!depthKm.ok) return depthKm;
    let at: DepthQueryOptions = { moment: atMoment.value };
    if (args[3] !== undefined) {
      const lat = parseFinite(args[3], 0, 'latitudeDeg');
      if (!lat.ok) return lat;
      const lon = parseFinite(args[4], 0, 'longitudeDeg');
      if (!lon.ok) return lon;
      at = { ...at, datum: 'local-surface', direction: directionAt(lat.value, lon.value) };
    }
    const reading = insideAtDepth(profile, depthKm.value * 1e3, at);
    if (!reading.ok) {
      return failed({
        kind: 'inside-error',
        say: describeInsideFault(reading.error),
        fault: reading.error,
      });
    }
    return succeeded({
      id: profile.id,
      radiusKm: profile.shape.meanRadiusM / 1e3,
      reading: reading.value,
    });
  }

  if (action === 'field' || action === 'line') {
    const xR = parseFinite(args[2], 1.2, 'xRadii');
    if (!xR.ok) return xR;
    const yR = parseFinite(args[3], 0, 'yRadii');
    if (!yR.ok) return yR;
    const zR = parseFinite(args[4], 0.2, 'zRadii');
    if (!zR.ok) return zR;

    const rM = profile.shape.meanRadiusM;
    const pointM: Vector3 = [xR.value * rM, yR.value * rM, zR.value * rM];
    const model = buildFieldModel(profile, atMoment.value);

    if (action === 'field') {
      const levels: readonly FieldLevel[] = ['scalar', 'dipole', 'all-poles'];
      const byLevel: Record<string, unknown> = {};
      for (const lv of levels) {
        const s = fieldAtPoint(model, pointM, lv);
        if (!s.ok) {
          return failed({ kind: 'field-error', say: describeFieldFault(s.error), fault: s.error });
        }
        byLevel[lv] = s.value;
      }
      return succeeded({
        id: model.bodyId,
        seconds: seconds(atMoment.value),
        regime: model.regime,
        dipoleTiltDeg: (model.dipoleTiltRad * 180) / Math.PI,
        surfaceEquatorialDipoleT: model.surfaceEquatorialDipoleT,
        surfaceMaxT: model.surfaceMaxT,
        reversal: model.reversal,
        divergenceRatio: normalizedDivergenceAt(model, pointM, 'all-poles'),
        levels: byLevel,
      });
    }

    const line = traceFieldLine(model, pointM, { sampleCount: 32 });
    if (!line.ok) {
      return failed({ kind: 'field-error', say: describeFieldFault(line.error), fault: line.error });
    }
    return succeeded({
      id: model.bodyId,
      regime: model.regime,
      topology: line.value.topology,
      lengthKm: line.value.lengthM / 1e3,
      apexRadii: line.value.apexRadiusM / rM,
      lShell: line.value.lShell,
      northFootDir: line.value.northFootDir,
      southFootDir: line.value.southFootDir,
      pointsCount: line.value.pointsM.length,
      pointsM: line.value.pointsM,
    });
  }

  if (action === 'wind') {
    if (target.value.bodyId && context.system) {
      const env = solveBodyEnvironment(context.system, target.value.bodyId, atMoment.value);
      if (!env.ok) {
        return failed({ kind: 'field-error', say: describeFieldFault(env.error), fault: env.error });
      }
      if (env.value.kind === 'star') {
        const wind1Au = stellarWindAt(
          {
            seed: env.value.inside.seed,
            luminosityW: env.value.inside.heat.surfaceOutflowW,
            ageGyr: env.value.inside.ageGyr,
            rotationPeriodS: env.value.inside.spinPeriodS,
            radiusM: env.value.inside.shape.meanRadiusM,
            flareActivity: env.value.activity.flareActivity,
          },
          [AU, 0, 0],
          atMoment.value,
        );
        return succeeded({ id: profile.id, kind: 'star', windAt1Au: wind1Au, activity: env.value.activity });
      }
      return succeeded({
        id: profile.id,
        kind: 'world',
        insolationWm2: env.value.insolationWm2,
        wind: env.value.wind,
        bubble: {
          shieldKind: env.value.bubble.shieldKind,
          magnetopauseRadii: env.value.bubble.magnetopauseRadii,
          bowShockRadii: env.value.bubble.bowShockRadiusM / env.value.field.radiusM,
          openSkyShare: env.value.bubble.openSkyShare,
        },
        oval: env.value.oval,
        belts: {
          present: env.value.belts.present,
          maxTrappedLShell: env.value.belts.maxTrappedLShell,
          zones: env.value.belts.zones,
        },
        loss: env.value.loss,
        doseAtEquator: doseHandoffAtPlace(env.value.field, env.value.wind, [1, 0, 0]),
      });
    }

    const distM = target.value.presetKey ? solarDistanceM(target.value.presetKey) : AU;
    const sunInput = SOLAR_SYSTEM_PRESETS.sun!;
    const sunInside = solveInside(sunInput);
    const flareActivity = sunInside.ok ? starActivityAt(sunInside.value, atMoment.value).flareActivity : 1;
    const wind = stellarWindAt(
      {
        seed: sunInput.seed,
        luminosityW: solarLuminosityW,
        ageGyr: profile.ageGyr,
        rotationPeriodS: sunInput.spinPeriodS,
        radiusM: sunInput.radiusM!,
        flareActivity,
      },
      [distM, 0, 0],
      atMoment.value,
    );
    const prelimField = buildFieldModel(profile, atMoment.value);
    const prelimBubble = worldBubbleOf(prelimField, wind, profile.surfacePressurePa);
    const moons = target.value.presetKey === 'jupiter'
      ? [{
          id: 'io',
          name: 'Io',
          radiusM: 1.8216e6,
          positionM: [4.217e8, 0, 0] as Vector3,
          orbitalSpeedMs: 17334,
          volcanicOutgassingKgS: 1000,
          subsurfaceOcean: false,
        }]
      : [];
    const field = prelimBubble.shieldKind === 'magnetosphere'
      ? buildFieldModel(profile, atMoment.value, {
          starDirection: [-1, 0, 0],
          magnetopauseRadiusM: prelimBubble.magnetopauseRadiusM,
          moons,
        })
      : prelimField;
    const bubble = worldBubbleOf(field, wind, profile.surfacePressurePa);
    const footprints = computeMoonFootprints(field, bubble, moons);
    const airSpecies = profile.bodyClass === 'gas-giant' || profile.bodyClass === 'sub-neptune'
      ? 'hydrogen'
      : target.value.presetKey === 'earth'
        ? 'air'
        : 'carbon dioxide';
    const oval = auroralOvalOf(field, wind, bubble, airSpecies, footprints);
    const belts = radiationBeltsOf(field, wind ? bubble : prelimBubble, footprints);
    const loss = airLossToWind(target.value.input, field, wind, bubble);

    return succeeded({
      id: profile.id,
      wind,
      bubble: {
        shieldKind: bubble.shieldKind,
        magnetopauseRadii: bubble.magnetopauseRadii,
        bowShockRadii: bubble.bowShockRadiusM / field.radiusM,
        openSkyShare: bubble.openSkyShare,
      },
      oval,
      belts: {
        present: belts.present,
        maxTrappedLShell: belts.maxTrappedLShell,
        zones: belts.zones,
      },
      loss,
      doseAtEquator: doseHandoffAtPlace(field, wind, [1, 0, 0]),
    });
  }

  const latDeg = parseFinite(args[2], 15, 'latDeg');
  if (!latDeg.ok) return latDeg;
  const lonDeg = parseFinite(args[3], 0, 'lonDeg');
  if (!lonDeg.ok) return lonDeg;

  const dir = directionAt(latDeg.value, lonDeg.value);
  const field = buildFieldModel(profile, atMoment.value);
  const activity = starActivityAt(profile, atMoment.value, field);
  const surface = starSurfaceAt(profile, dir, atMoment.value, { field, activity });

  return succeeded({
    id: profile.id,
    seconds: seconds(atMoment.value),
    activity,
    surface,
  });
}
