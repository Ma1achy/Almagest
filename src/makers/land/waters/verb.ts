import { waterBalance } from './balance';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { steps, type Moment } from '../../../universe/time/clock';
import { cutThroughSea, type SeaCutColourMode } from './debug/cut';
import { debugWaterPicture, type WaterDebugMode } from './debug/map';
import { openWaters, type WatersFace, type WatersFault, type WatersWorld } from './face';
import type { WaterLightAt } from './light/incident';
import type { FloatingBodyRecord } from './sea/float';

export type WatersVerbAsk = {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, unknown>>;
  readonly moment?: Moment;
  readonly lightAt?: WaterLightAt;
} & ({ readonly world: WatersWorld } | { readonly face: WatersFace });

export type WatersVerbFault =
  | { readonly kind: 'unknown-action'; readonly action: string; readonly allowed: readonly string[] }
  | { readonly kind: 'bad-number'; readonly name: string; readonly text: string }
  | { readonly kind: 'unknown-debug-mode'; readonly mode: string }
  | WatersFault;

const ACTIONS = ['at', 'why', 'light', 'tides', 'waves', 'depth', 'float', 'cut', 'debug', 'budget', 'balance', 'harbour', 'runoff'] as const;
const DEBUG_MODES: readonly WaterDebugMode[] = ['level', 'flow', 'depth', 'waves', 'tides', 'ice', 'zones'];
const DEG_TO_RAD = Math.PI / 180;

function parseNumber(raw: unknown, fallback: number, name: string): Result<number, WatersVerbFault> {
  if (raw === undefined || raw === '') return succeeded(fallback);
  const text = String(raw);
  const n = Number(text);
  return Number.isFinite(n) ? succeeded(n) : failed({ kind: 'bad-number', name, text });
}

function parseChangeMap(raw: unknown): Result<Record<string, number>, WatersVerbFault> {
  const out: Record<string, number> = {};
  if (raw === undefined || raw === '') return succeeded(out);
  for (const piece of String(raw).split(',').filter(Boolean)) {
    const [key = '', val = ''] = piece.split('=');
    const n = Number(val);
    if (!key || !Number.isFinite(n)) return failed({ kind: 'bad-number', name: key || 'change', text: piece });
    out[key] = n;
  }
  return succeeded(out);
}

function dirOfLatLon(latDeg: number, lonDeg: number): Vector3 {
  const c = Math.cos(latDeg * DEG_TO_RAD);
  return [
    c * Math.cos(lonDeg * DEG_TO_RAD),
    c * Math.sin(lonDeg * DEG_TO_RAD),
    Math.sin(latDeg * DEG_TO_RAD),
  ];
}

function runAction(
  action: (typeof ACTIONS)[number],
  args: readonly string[],
  flags: WatersVerbAsk['flags'],
  changes: Record<string, number>,
  face: WatersFace,
  atMoment: Moment,
  lightAt?: WaterLightAt,
): Result<object, WatersVerbFault> {
  switch (action) {
    case 'runoff': {
      const lat = parseNumber(args[0], 0, 'latitude');
      const lon = parseNumber(args[1], 0, 'longitude');
      const footprint = parseNumber(flags.distance, changes.footprintM ?? 0.5, 'footprint');
      if (!lat.ok) return lat;
      if (!lon.ok) return lon;
      if (!footprint.ok) return footprint;
      const read = face.runoff({ dir: dirOfLatLon(lat.value, lon.value), footprintM: footprint.value }, atMoment);
      return read.ok ? succeeded({ latitudeDeg: lat.value, longitudeDeg: lon.value, ...read.value }) : read;
    }
    case 'at':
    case 'why':
    case 'light':
    case 'harbour':
    case 'tides':
    case 'waves': {
      const lat = parseNumber(args[0], 0, 'latitude');
      const lon = parseNumber(args[1], 0, 'longitude');
      const depth = parseNumber(flags.height, changes.depthM ?? 0, 'depth');
      const footprint = parseNumber(flags.distance, changes.footprintM ?? 0.5, 'footprint');
      if (!lat.ok) return lat;
      if (!lon.ok) return lon;
      if (!depth.ok) return depth;
      if (!footprint.ok) return footprint;

      const res = face.at({
        dir: dirOfLatLon(lat.value, lon.value),
        subSurfaceDepthM: depth.value,
        footprintM: footprint.value,
      }, atMoment);
      if (!res.ok) return res;
      const r = res.value;

      if (action === 'light') {
        if (!lightAt) return failed({ kind: 'surface-forcing', cause: { kind: 'part-not-in-yet', what: 'incident light at this water surface' } });
        const light = lightAt({ direction: dirOfLatLon(lat.value, lon.value), cellM: footprint.value }, r);
        return light.ok ? succeeded({ latitudeDeg: lat.value, longitudeDeg: lon.value, light: light.value, why: r.why })
          : failed({ kind: 'surface-forcing', cause: light.error });
      }
      if (action === 'why') return succeeded({
        latitudeDeg: lat.value, longitudeDeg: lon.value, cellM: footprint.value,
        why: r.why, level: r.level, bedHeightM: r.bedHeightM, surfaceLevelM: r.surfaceLevelM,
        flowMS: [r.flowEastMS, r.flowNorthMS, r.flowUpMS], wave: r.wave, ice: r.ice,
      });
      if (action === 'harbour') {
        return succeeded({ latitudeDeg: lat.value, longitudeDeg: lon.value, harbour: r.harbour, why: r.why });
      }
      if (action === 'tides') {
        return succeeded({
          latitudeDeg: lat.value,
          longitudeDeg: lon.value,
          tide: r.level.tide,
          schedule: r.happening.tideSchedule,
          stormSurgeM: r.level.stormSurgeM,
          stillLevelM: r.stillLevelM,
        });
      }
      if (action === 'waves') {
        return succeeded({
          latitudeDeg: lat.value,
          longitudeDeg: lon.value,
          footprintM: footprint.value,
          swellSource: r.swellSource,
          wave: r.wave,
          particles: r.particles,
          sound: r.sound,
        });
      }
      return succeeded({
        latitudeDeg: lat.value,
        longitudeDeg: lon.value,
        present: r.present,
        surfacePresent: r.surfacePresent,
        bodyKind: r.bodyKind,
        liquid: r.liquid,
        stillLevelM: r.stillLevelM,
        surfaceLevelM: r.surfaceLevelM,
        bedHeightM: r.bedHeightM,
        depthM: r.depthM,
        waterTableM: r.waterTableM,
        flowMS: [r.flowEastMS, r.flowNorthMS, r.flowUpMS],
        ...(r.riverDischargeM3S !== undefined && { riverDischargeM3S: r.riverDischargeM3S }),
        warmthK: r.warmthK,
        saltGKg: r.saltGKg,
        clearnessM: r.clearnessM,
        iceThicknessM: r.iceThicknessM,
        iceCoverShare: r.iceCoverShare,
        iceCarriesKg: r.iceCarriesKg,
        zone: r.column.zone,
        wildZone: r.column.wildZone,
        why: r.why,
      });
    }

    case 'depth': {
      const lat = parseNumber(args[0], 0, 'latitude');
      const lon = parseNumber(args[1], 0, 'longitude');
      if (!lat.ok) return lat;
      if (!lon.ok) return lon;
      const dir = dirOfLatLon(lat.value, lon.value);
      const top = face.at({ dir, subSurfaceDepthM: 0 }, atMoment);
      if (!top.ok) return top;
      const totalDepthM = top.value.surfacePresent ? top.value.depthM : 0;
      const stops = totalDepthM > 0 ? [0, 0.05, 0.15, 0.35, 0.65, 0.9, 1.0].map(f => f * totalDepthM) : [0];
      const profile = [];
      for (const z of stops) {
        const sub = face.at({ dir, subSurfaceDepthM: z }, atMoment);
        if (!sub.ok) return sub;
        const c = sub.value.column;
        profile.push({
          depthM: c.depthM,
          pressureBar: c.pressureBar,
          warmthK: c.warmthK,
          saltGKg: c.saltGKg,
          lightWm2: c.optics.totalVisibleWm2,
          blueGreenRedWm2: c.optics.blueGreenRedWm2,
          bestWavelengthNm: c.optics.bestWavelengthNm,
          flowMS: [sub.value.flowEastMS, sub.value.flowNorthMS, sub.value.flowUpMS],
          layer: c.layer,
          zone: c.zone,
          wildZone: c.wildZone,
          ventStrength: c.vent.strength,
        });
      }
      return succeeded({
        latitudeDeg: lat.value,
        longitudeDeg: lon.value,
        totalDepthM,
        habitability: top.value.column.habitability,
        dailyClimbLayerDepthM: top.value.column.dailyClimbLayerDepthM,
        profile,
      });
    }

    case 'float': {
      const lat = parseNumber(args[0], 0, 'latitude');
      const lon = parseNumber(args[1], 0, 'longitude');
      if (!lat.ok) return lat;
      if (!lon.ok) return lon;
      const bodyRecord: FloatingBodyRecord = {
        id: 'probe-vessel',
        parts: [{
          name: 'hull',
          offsetEastM: changes.offsetEastM ?? 0,
          offsetNorthM: changes.offsetNorthM ?? 0,
          offsetUpM: 0,
          halfEastM: changes.halfEastM ?? 2.5,
          halfNorthM: changes.halfNorthM ?? 1.1,
          halfUpM: changes.halfUpM ?? 0.75,
          massKg: changes.massKg ?? 4200,
          floodedShare: changes.floodedShare ?? 0,
          hydrogenMoles: changes.hydrogenMoles ?? 0,
        }],
      };
      const width = flags.distance ?? changes.footprintM;
      const footprint = parseNumber(width, NaN, 'footprint');
      if (!footprint.ok) return footprint;
      const res = face.float(bodyRecord, {
        dir: dirOfLatLon(lat.value, lon.value),
        ...(Number.isFinite(footprint.value) && { footprintM: footprint.value }),
      }, atMoment);
      return res.ok ? succeeded(res.value) : res;
    }

    case 'cut': {
      const lat1 = parseNumber(args[0], -20, 'startLatitude');
      const lon1 = parseNumber(args[1], -30, 'startLongitude');
      const lat2 = parseNumber(args[2], 20, 'endLatitude');
      const lon2 = parseNumber(args[3], 30, 'endLongitude');
      if (!lat1.ok) return lat1;
      if (!lon1.ok) return lon1;
      if (!lat2.ok) return lat2;
      if (!lon2.ok) return lon2;
      const colourMode: SeaCutColourMode = 'zones';
      const cutRes = cutThroughSea(
        face,
        dirOfLatLon(lat1.value, lon1.value),
        dirOfLatLon(lat2.value, lon2.value),
        atMoment,
        Math.trunc(changes.columns ?? 24),
        Math.trunc(changes.rows ?? 12),
        colourMode,
      );
      if (!cutRes.ok) return cutRes;
      return succeeded({
        columnsCount: cutRes.value.columns.length,
        rowsCount: cutRes.value.rowsCount,
        topElevationM: cutRes.value.topElevationM,
        bottomElevationM: cutRes.value.bottomElevationM,
        columns: cutRes.value.columns,
        pixelCount: cutRes.value.pixels.length,
      });
    }

    case 'debug': {
      const modeText = args[0] ?? 'flow';
      if (!DEBUG_MODES.some(m => m === modeText)) {
        return failed({ kind: 'unknown-debug-mode', mode: modeText });
      }
      const pic = debugWaterPicture(
        face,
        modeText as WaterDebugMode,
        atMoment,
        Math.trunc(changes.width ?? 36),
        Math.trunc(changes.height ?? 18),
        changes.depthM ?? 0,
      );
      if (!pic.ok) return pic;
      return succeeded({
        mode: pic.value.mode,
        width: pic.value.width,
        height: pic.value.height,
        unit: pic.value.unit,
        minValue: pic.value.minValue,
        maxValue: pic.value.maxValue,
        arrowsCount: pic.value.arrows.length,
        sampleArrows: pic.value.arrows.slice(0, 16),
        legend: pic.value.legend,
      });
    }

    case 'balance': {
      const places = parseNumber(args[0], 2000, 'places');
      if (!places.ok) return places;
      const told = waterBalance(face, atMoment, Math.min(8000, Math.max(16, Math.trunc(places.value))), [10, 200, 1000]);
      return told.ok ? succeeded({ boxHalfM: 5000, depths: told.value }) : told;
    }

    case 'budget': {
      return succeeded(face.annualBudget(24));
    }
  }
}

export function sayWatersFault(fault: WatersVerbFault): string {
  switch (fault.kind) {
    case 'unknown-action':
      return `Use water ${fault.allowed.join('|')} instead of ${fault.action}`;
    case 'bad-number':
      return `Give ${fault.name} as a finite number instead of ${fault.text}`;
    case 'unknown-debug-mode':
      return `Choose debug mode level, flow, depth, waves, tides, ice or zones instead of ${fault.mode}`;
    case 'invalid-world':
      return `Invalid world ${fault.field}: ${fault.value}`;
    case 'invalid-direction':
      return `Give a non-zero 3D unit direction instead of [${fault.dir.join(', ')}]`;
    case 'invalid-query-number':
      return `Invalid query ${fault.field}: ${fault.value}`;
    case 'surface-forcing':
      return `Water forcing is unavailable: ${fault.cause.kind}`;
    case 'no-river-at-place':
      return 'Choose a place on a surveyed river';
    case 'empty-body-parts':
      return `Floating body ${fault.id} has no parts`;
    case 'invalid-part-dimensions':
      return `Floating body ${fault.id} part ${fault.part} has non-positive dimensions or mass`;
    case 'no-liquid-present':
      return `No standing liquid at this place to float ${fault.id}`;
    default:
      return unhandled(fault);
  }
}

export function waterMoment(at: unknown, usual: Moment): Result<Moment, WatersVerbFault> {
  const seconds = parseNumber(at, NaN, 'at');
  if (!seconds.ok) return seconds;
  return succeeded(Number.isFinite(seconds.value) ? steps(seconds.value) : usual);
}

export function watersAsked(ask: WatersVerbAsk): Result<object, WatersVerbFault> {
  const [actionText = 'at', ...restArgs] = ask.args;
  if (!ACTIONS.some(a => a === actionText)) {
    return failed({ kind: 'unknown-action', action: actionText, allowed: ACTIONS });
  }
  const changes = parseChangeMap(ask.flags.change);
  if (!changes.ok) return changes;
  const atMoment = waterMoment(ask.flags.at, ask.moment ?? 0n);
  if (!atMoment.ok) return atMoment;

  const opened = 'face' in ask ? succeeded(ask.face) : openWaters(ask.world);
  if (!opened.ok) return opened;

  return runAction(actionText as (typeof ACTIONS)[number], restArgs, ask.flags, changes.value, opened.value, atMoment.value, ask.lightAt);
}
