import { add, scale, unit } from '../../../../core/math/vec';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import type { AuroralOval } from '../../../cosmos/magnetism/records';
import type { Vec3 } from '../../../shared/light/records';
import type { EmitterRecord } from '../../../shared/light/adapters/emit/record';
import { localEastNorth } from '../math';
import type { WeatherSample } from '../sky/column';
import { lightningStrokeEmitter, volcanicLightningEmitters, type VolcanicLightningParams } from './discharges';
import { airglowEmitter, localAuroraEmitter, meteorActiveAt, meteorOrFallEmitter, noctilucentCloudEmitter, type MeteorFallParams } from './upper-sky';

export * from './discharges';
export * from './upper-sky';

export interface WeatherSkyContext {
  readonly address: string;
  readonly seed: number;
  readonly direction: Vec3;
  readonly areaM2: number;
  readonly sample: WeatherSample;
  readonly o2Share: number;
  readonly co2Share?: number;
  readonly starFluxWm2?: number;
  readonly starTemperatureK?: number;
  readonly oval?: AuroralOval;
  readonly falls?: readonly Omit<MeteorFallParams, 'address' | 'seed' | 'surfacePressurePa'>[];
  readonly volcanic?: Omit<VolcanicLightningParams, 'address' | 'seed' | 'moment'>;
}

export interface PlacedWeatherEmitter {
  readonly record: EmitterRecord;
  readonly positionAt: Vec3;
  readonly radiusM?: number;
}

function canonicalThingAddress(baseAddress: string, thing: string): string {
  const parsed = placeParts(baseAddress);
  return parsed.ok ? placeKey({ ...parsed.value, thing }) : `${baseAddress}/${thing}`;
}

export function weatherSkyEmitters(ctx: WeatherSkyContext): readonly EmitterRecord[] {
  const out: EmitterRecord[] = [];
  const { sample } = ctx;

  for (const [idx, stroke] of (sample.strokes ?? []).entries()) {
    if (!(stroke.relativeLight > 0)) continue;
    out.push(lightningStrokeEmitter({
      address: canonicalThingAddress(ctx.address, `lightning-${idx}-${stroke.key}`),
      flash: stroke,
      stormBaseM: sample.sky.storm.baseM,
      stormTopM: sample.sky.storm.topM,
      giantAtmosphere: sample.giant,
      normal: ctx.direction,
    }));
  }

  if (ctx.volcanic) {
    for (const [idx, bolt] of volcanicLightningEmitters({
      ...ctx.volcanic,
      address: ctx.address,
      seed: ctx.seed,
      moment: sample.moment,
    }).entries()) {
      const addr = canonicalThingAddress(ctx.address, `volcanic-lightning-${idx}`);
      out.push({ ...bolt, id: addr, address: addr });
    }
  }

  if (ctx.oval) {
    const aurora = localAuroraEmitter({
      address: ctx.address,
      seed: ctx.seed,
      oval: ctx.oval,
      direction: ctx.direction,
      areaM2: ctx.areaM2,
    });
    if (aurora) {
      const addr = canonicalThingAddress(ctx.address, 'aurora');
      out.push({ ...aurora, id: addr, address: addr });
    }
  }

  const airglow = airglowEmitter({
    address: ctx.address,
    seed: ctx.seed,
    areaM2: ctx.areaM2,
    surfacePressurePa: sample.surfacePressurePa,
    o2Share: ctx.o2Share,
    co2Share: ctx.co2Share,
    observerAltitudeM: sample.altitudeM,
  });
  if (airglow) {
    const addr = canonicalThingAddress(ctx.address, 'airglow');
    out.push({ ...airglow, id: addr, address: addr });
  }

  const noctilucent = noctilucentCloudEmitter({
    address: ctx.address,
    seed: ctx.seed,
    areaM2: ctx.areaM2,
    noctilucentStrength: sample.sky.upper.noctilucentStrength,
    solarElevationDeg: sample.solarElevationDeg,
    starFluxWm2: ctx.starFluxWm2 ?? 1361,
    starTemperatureK: ctx.starTemperatureK ?? 5772,
  });
  if (noctilucent) {
    const addr = canonicalThingAddress(ctx.address, 'noctilucent');
    out.push({ ...noctilucent, id: addr, address: addr });
  }

  for (const [idx, fall] of (ctx.falls ?? []).entries()) {
    const durationS = fall.durationS ?? Math.min(12, 0.8 + 0.5 * Math.log10(Math.max(100, fall.kineticEnergyJ)));
    if (!meteorActiveAt(fall.startMoment, durationS, sample.moment)) continue;
    const meteor = meteorOrFallEmitter({
      ...fall,
      durationS,
      address: ctx.address,
      seed: ctx.seed ^ (idx + 17),
      surfacePressurePa: sample.surfacePressurePa,
    });
    if (meteor) {
      const addr = canonicalThingAddress(ctx.address, `fall-${idx}`);
      out.push({ ...meteor, id: addr, address: addr });
    }
  }

  return out;
}

export function placedWeatherEmitters(
  ctx: WeatherSkyContext & { readonly radiusM: number; readonly heightM?: number },
): readonly PlacedWeatherEmitter[] {
  const dir = unit(ctx.direction);
  const { east, north } = localEastNorth(dir);
  const groundPos = scale(dir, ctx.radiusM + (ctx.heightM ?? 0));
  const areaRadiusM = Math.sqrt(Math.max(1, ctx.areaM2) / Math.PI);
  const records = weatherSkyEmitters(ctx);
  const strokes = (ctx.sample.strokes ?? []).filter(s => s.relativeLight > 0);
  const out: PlacedWeatherEmitter[] = [];
  let strokeIdx = 0;

  for (const record of records) {
    if (record.course?.form === 'strokes' && strokeIdx < strokes.length) {
      const stroke = strokes[strokeIdx++]!;
      const atAlt = add(groundPos, dir, stroke.originAltitudeM);
      const positionAt = add(add(atAlt, east, stroke.offsetEastM), north, stroke.offsetNorthM);
      out.push({
        record,
        positionAt,
        radiusM: Math.max(50, 0.25 * Math.max(ctx.sample.sky.storm.topM - ctx.sample.sky.storm.baseM, stroke.originAltitudeM)),
      });
      continue;
    }
    if (record.id.endsWith('aurora')) {
      const peakM = (ctx.oval?.peakAltitudeKm ?? 115) * 1000;
      out.push({ record, positionAt: add(groundPos, dir, peakM), radiusM: areaRadiusM });
      continue;
    }
    if (record.id.endsWith('airglow')) {
      out.push({ record, positionAt: add(groundPos, dir, 90000), radiusM: areaRadiusM });
      continue;
    }
    if (record.id.endsWith('noctilucent')) {
      out.push({ record, positionAt: add(groundPos, dir, 82000), radiusM: areaRadiusM });
      continue;
    }
    out.push({
      record,
      positionAt: add(groundPos, dir, Math.max(1000, ctx.sample.sky.storm.baseM || 5000)),
      radiusM: Math.max(50, Math.sqrt(Math.max(1, record.areaM2) / Math.PI)),
    });
  }

  return out;
}
