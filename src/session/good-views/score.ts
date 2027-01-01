import { MOST_FLASHES_PER_KM2_H } from '../../makers/land/weather/sky/storms/lightning';
import { smoothstep01 } from '../../core/math/smooth';
import { clamp, dot, PI } from '../../core/math/vec';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { DayPart, LensKind, RareEvent, RareEventKind, ScoreBreakdown, StandKind, ViewCause, ViewHour, ViewLens } from './gives';
import { EVENT_CATALOGUE, FRAMING_RULES, FULL_FRAME_HEIGHT_MM, GEOMETRY_RULES, LENS_TABLE, LIGHT_RULES, VIEW_WEIGHTS } from './rules';

export interface SightProfile {
  readonly groundHeightM: number;
  readonly eyeHeightAboveGroundM: number;
  readonly standSlopeSin: number;
  readonly minHeightM: number;
  readonly maxHeightM: number;
  readonly reliefM: number;
  readonly peakSlopeSin: number;
  readonly targetNormal: Vec3;
  readonly targetDistanceM: number;
  readonly nearAnchorM: number;
  readonly farVisibleM: number;
  readonly verticalSpanRad: number;
  readonly targetElevationRad: number;
  readonly clearanceShare: number;
  readonly lateralFramingShare: number;
  readonly bareRockShare: number;
  readonly incisionM: number;
  readonly landformCount: number;
  readonly landformLabels: readonly string[];
  readonly passageCount: number;
}

export interface WaterObservation {
  readonly standUnderWater: boolean;
  readonly standNearShore: boolean;
  readonly surfaceSeenShare: number;
  readonly bodyKind: 'none' | 'sea' | 'lake' | 'river' | 'pool' | 'ground-water';
  readonly clearnessM: number;
  readonly waveHeightM: number;
  readonly foamShare: number;
  readonly flowSpeedMS: number;
  readonly dischargeM3S: number;
  readonly iceCoverShare: number;
  readonly tideHeightM: number;
}

export interface LightObservation {
  readonly sun: Vec3;
  readonly solarElevationDeg: number;
  readonly crossLightDeg: number;
  readonly targetFacingSun: number;
  readonly directPowerNmgy: number;
  readonly skyPowerNmgy: number;
  readonly warmthRatio: number;
  readonly shadowShare: number;
  readonly otherSunsAloft: number;
  readonly transmission: number | null;
  readonly companionAngularDeg: number;
}

export interface WeatherObservation {
  readonly visibilityM: number;
  readonly cloudCoverTotal: number;
  readonly cloudCoverLow: number;
  readonly dominantCloudKind: string;
  readonly fogIntensity: number;
  readonly fogDepthM: number;
  readonly stormIntensity: number;
  readonly flashRatePerKm2H: number;
  readonly frontalLift: number;
  readonly orographicWave: boolean;
  readonly rainRateMmH: number;
  readonly upperCloudStrength: number;
  readonly dustStormActive: boolean;
  readonly haboobWall: number;
}

export interface ThingsObservation {
  readonly foregroundScaleCount: number;
  readonly obstructionShare: number;
}

export interface AgeObservation {
  readonly ageGyr: number | null;
  readonly phase: string;
  readonly stage: string;
}

export interface ViewObservation {
  readonly sight: SightProfile;
  readonly water: WaterObservation | null;
  readonly light: LightObservation | null;
  readonly weather: WeatherObservation | null;
  readonly things: ThingsObservation | null;
  readonly age: AgeObservation | null;
  readonly requestedFovYDeg?: number;
}

export interface ScoredView {
  readonly standKind: StandKind;
  readonly lens: ViewLens;
  readonly score: ScoreBreakdown;
  readonly events: readonly RareEvent[];
  readonly causes: readonly ViewCause[];
  readonly reason: string;
}

const DEG_PER_RAD = 180 / PI;
const RAD_PER_DEG = PI / 180;

export function dayPartFor(solarElevationDeg: number | null, localSolarHour: number | null): DayPart | 'unknown' {
  if (solarElevationDeg === null) return 'unknown';
  if (solarElevationDeg < LIGHT_RULES.nightLimitDeg) return 'night';
  if (solarElevationDeg < 0) return 'twilight';
  const afternoon = localSolarHour !== null && localSolarHour >= 12;
  if (solarElevationDeg <= 8) return afternoon ? 'dusk' : 'dawn';
  if (solarElevationDeg <= LIGHT_RULES.goldenHighDeg) return 'golden-hour';
  if (solarElevationDeg >= 52) return 'midday';
  return afternoon ? 'afternoon' : 'morning';
}

export function lensKindFor(focalLengthMm: number): LensKind {
  if (focalLengthMm < 32) return 'wide';
  if (focalLengthMm < 68) return 'normal';
  if (focalLengthMm < 115) return 'medium';
  return 'telephoto';
}

export function chooseLens(verticalSpanRad: number, hasSkyDrama: boolean, requestedFovYDeg?: number): ViewLens {
  const safeSpan = clamp(verticalSpanRad, 0.03, 1.35);
  let idealFovDeg = clamp((safeSpan / FRAMING_RULES.targetSubjectFill) * DEG_PER_RAD, 7.5, 74);
  if (hasSkyDrama && idealFovDeg < FRAMING_RULES.skyEventMinFovDeg) {
    idealFovDeg = Math.min(62, Math.max(idealFovDeg, FRAMING_RULES.skyEventMinFovDeg));
  }
  let chosenFovDeg: number;
  let focalLengthMm: number;
  let kind: LensKind;
  if (requestedFovYDeg !== undefined && Number.isFinite(requestedFovYDeg) && requestedFovYDeg > 1 && requestedFovYDeg < 140) {
    chosenFovDeg = Math.round(requestedFovYDeg * 1000) / 1000;
    focalLengthMm = Math.round((FULL_FRAME_HEIGHT_MM / (2 * Math.tan((chosenFovDeg * RAD_PER_DEG) / 2))) * 10) / 10;
    kind = lensKindFor(focalLengthMm);
  } else {
    let best = LENS_TABLE[0]!;
    let bestGap = Infinity;
    for (const entry of LENS_TABLE) {
      const gap = Math.abs(Math.log(entry.fovYDeg / idealFovDeg));
      if (gap < bestGap) { bestGap = gap; best = entry; }
    }
    chosenFovDeg = best.fovYDeg;
    focalLengthMm = best.focalLengthMm;
    kind = best.kind;
  }
  const fill = safeSpan / (chosenFovDeg * RAD_PER_DEG);
  const lowFit = smoothstep01(0.04, FRAMING_RULES.minGoodFill, fill);
  const highFit = 1 - smoothstep01(FRAMING_RULES.maxGoodFill, 1.85, fill);
  const centerBonus = 1 - 0.18 * clamp(Math.abs(fill - FRAMING_RULES.targetSubjectFill) / 0.55, 0, 1);
  const fitScore = clamp(lowFit * highFit * centerBonus, 0.15, 1);
  return { kind, fovYDeg: chosenFovDeg, focalLengthMm, subjectFillShare: Math.round(fill * 1000) / 1000, fitScore };
}

export function classifyStand(sight: SightProfile, water: WaterObservation | null): StandKind {
  if (water?.standNearShore && water.surfaceSeenShare > 0.12) {
    return water.bodyKind === 'lake' || water.bodyKind === 'river' || water.bodyKind === 'pool' ? 'water-edge' : 'shore';
  }
  const dropBelowM = sight.groundHeightM - sight.minHeightM;
  const riseAboveM = sight.maxHeightM - sight.groundHeightM;
  if (dropBelowM > 80 && sight.targetElevationRad < -0.04) return dropBelowM > riseAboveM ? 'rim' : 'overlook';
  if (sight.lateralFramingShare > 0.45 && riseAboveM > 60) return sight.incisionM > 20 ? 'floor' : 'pass';
  if (sight.standSlopeSin > 0.18 && dropBelowM > 40) return 'ridge';
  if (riseAboveM > 60) return 'floor';
  return 'plain';
}

function scoreShape(sight: SightProfile, water: WaterObservation | null): { score: number; detail: string } {
  const logRelief = Math.log10(Math.max(sight.reliefM, 1));
  const reliefScore = smoothstep01(Math.log10(GEOMETRY_RULES.reliefLowM), Math.log10(GEOMETRY_RULES.reliefHighM), logRelief);
  const steepScore = smoothstep01(GEOMETRY_RULES.slopeLowSin, GEOMETRY_RULES.slopeHighSin, sight.peakSlopeSin);
  const contrastScore = smoothstep01(
    GEOMETRY_RULES.slopeContrastLow,
    GEOMETRY_RULES.slopeContrastHigh,
    Math.max(0, sight.peakSlopeSin - sight.standSlopeSin * 0.55),
  );
  const incisionBonus = 0.08 * smoothstep01(GEOMETRY_RULES.incisionLowM, GEOMETRY_RULES.incisionHighM, sight.incisionM);
  const rockBonus = 0.06 * clamp(sight.bareRockShare, 0, 1) * smoothstep01(0.15, 0.55, sight.peakSlopeSin);
  const landformBonus = 0.05 * smoothstep01(0, 2, sight.landformCount);
  const passageBonus = sight.passageCount > 0 ? 0.10 : 0;
  const shoreBonus = water && water.surfaceSeenShare > 0.12 && sight.reliefM > 40 ? 0.05 : 0;
  const score = clamp(
    0.45 * reliefScore + 0.30 * steepScore + 0.15 * contrastScore + incisionBonus + rockBonus + landformBonus + passageBonus + shoreBonus,
    0,
    1,
  );
  const slopeDeg = Math.round(Math.asin(clamp(sight.peakSlopeSin, 0, 1)) * DEG_PER_RAD);
  const detail = `${Math.round(sight.reliefM)} m vertical relief, peak slope ${slopeDeg} deg${sight.passageCount > 0 ? ', natural rock passage' : ''}`;
  return { score, detail };
}

function scoreLight(light: LightObservation, weather: WeatherObservation | null, hasNightEvent: boolean): { score: number; detail: string } {
  const el = light.solarElevationDeg;
  let elevationScore: number;
  if (el < LIGHT_RULES.nightLimitDeg) {
    elevationScore = hasNightEvent ? 0.48 : 0.05;
  } else if (el < 0) {
    const t = smoothstep01(LIGHT_RULES.nightLimitDeg, 0, el);
    elevationScore = hasNightEvent ? 0.55 + 0.30 * t : 0.12 + 0.52 * t;
  } else if (el <= LIGHT_RULES.goldenHighDeg) {
    elevationScore = 0.72 + 0.28 * smoothstep01(0, 8, el);
  } else if (el <= LIGHT_RULES.rakingHighDeg) {
    elevationScore = 1.0 - 0.14 * smoothstep01(LIGHT_RULES.goldenHighDeg, LIGHT_RULES.rakingHighDeg, el);
  } else {
    elevationScore = 0.86 - 0.60 * smoothstep01(LIGHT_RULES.rakingHighDeg, LIGHT_RULES.noonFlatDeg, el);
  }

  const cross = clamp(light.crossLightDeg, 0, 180);
  const inCross = smoothstep01(12, LIGHT_RULES.crossIdealLowDeg, cross) * (1 - smoothstep01(LIGHT_RULES.crossIdealHighDeg, 168, cross));
  const rimBonus = el > -2 && el < 16 && cross < 35 ? 0.62 * (1 - cross / 35) : 0;
  const crossScore = clamp(0.32 + 0.68 * Math.max(inCross, rimBonus), 0, 1);

  const faceScore = el > 0
    ? 0.28 + 0.72 * smoothstep01(0.02, 0.28, light.targetFacingSun) * (1 - 0.22 * smoothstep01(0.86, 1, light.targetFacingSun))
    : hasNightEvent ? 0.55 : 0.15;

  const totalPower = light.directPowerNmgy + light.skyPowerNmgy;
  const directShare = totalPower > 0 ? light.directPowerNmgy / totalPower : 0;
  const clarityScore = el > 0 ? 0.35 + 0.65 * smoothstep01(0.08, 0.55, directShare) : hasNightEvent ? 0.60 : 0.15;
  const warmthBoost = el > -2 && el < 25 ? 0.14 * smoothstep01(1.05, 1.85, light.warmthRatio) : 0;
  let skyDrama = 0;
  if (weather) {
    const broken = smoothstep01(0.08, 0.25, weather.cloudCoverTotal) * (1 - smoothstep01(0.75, 0.96, weather.cloudCoverTotal));
    const overcastPenalty = 0.32 * smoothstep01(0.82, 0.98, weather.cloudCoverLow) * (1 - weather.stormIntensity);
    skyDrama = 0.16 * broken - overcastPenalty;
  }
  const contrastScore = clamp(clarityScore + warmthBoost + skyDrama, 0.05, 1);
  const eclipseBoost = el > 0 && light.shadowShare > 0.15 ? 0.12 * smoothstep01(0.15, 0.9, light.shadowShare) : 0;

  const score = clamp(0.40 * elevationScore + 0.30 * crossScore + 0.15 * faceScore + 0.15 * contrastScore + eclipseBoost, 0, 1);
  const detail = `sun ${el.toFixed(1)} deg high, ${Math.round(cross)} deg cross-light${light.shadowShare > 0.1 ? `, ${Math.round(light.shadowShare * 100)}% eclipsed` : ''}`;
  return { score, detail };
}

function detectEvents(obs: ViewObservation): readonly RareEvent[] {
  const events: RareEvent[] = [];
  const push = (kind: RareEventKind, strength: number, detail: string) => {
    if (!(strength > 0.05)) return;
    events.push({ kind, strength: clamp(strength, 0, 1), label: EVENT_CATALOGUE[kind].label, detail });
  };
  const { sight, water, light, weather, age } = obs;

  if (light) {
    if (light.solarElevationDeg > 1.5 && light.shadowShare > 0.08) {
      push('eclipse', smoothstep01(0.08, 0.85, light.shadowShare), `${Math.round(light.shadowShare * 100)}% of star covered`);
    }
    if (light.otherSunsAloft > 0 && light.solarElevationDeg > -4) {
      push('double-sun', Math.min(1, 0.65 + 0.25 * light.otherSunsAloft), `${light.otherSunsAloft + 1} suns in the sky`);
    }
    if (light.companionAngularDeg >= 0.8) {
      push('giant-in-sky', smoothstep01(0.8, 8, light.companionAngularDeg), `companion ${light.companionAngularDeg.toFixed(1)} deg across`);
    }
    if (light.solarElevationDeg >= LIGHT_RULES.goldenLowDeg && light.solarElevationDeg <= LIGHT_RULES.goldenHighDeg) {
      const golden = smoothstep01(0.5, 4, light.solarElevationDeg) * (1 - smoothstep01(12, LIGHT_RULES.goldenHighDeg + 2, light.solarElevationDeg));
      push('golden-hour', Math.max(0.45, golden), `low sun at ${light.solarElevationDeg.toFixed(1)} deg`);
    }
    if (
      light.solarElevationDeg >= 10 &&
      light.solarElevationDeg <= LIGHT_RULES.rakingHighDeg &&
      light.crossLightDeg >= LIGHT_RULES.crossIdealLowDeg &&
      light.crossLightDeg <= LIGHT_RULES.crossIdealHighDeg &&
      sight.peakSlopeSin >= 0.30
    ) {
      const rake = smoothstep01(0.30, 0.65, sight.peakSlopeSin) * (1 - 0.35 * Math.abs(light.crossLightDeg - LIGHT_RULES.crossPeakDeg) / 55);
      push('raking-light', Math.max(0.4, rake), `${Math.round(light.crossLightDeg)} deg side-light raking steep relief`);
    }
  }

  if (weather) {
    if (weather.flashRatePerKm2H > 0) {
      push('lightning', smoothstep01(0, MOST_FLASHES_PER_KM2_H, weather.flashRatePerKm2H), `${weather.flashRatePerKm2H.toFixed(2)} flashes/km2/h`);
    }
    if (weather.stormIntensity >= 0.22 || weather.frontalLift >= 0.35) {
      push('storm-front', Math.max(weather.stormIntensity, weather.frontalLift), weather.dominantCloudKind);
    }
    if (weather.orographicWave || /lenticularis/i.test(weather.dominantCloudKind)) {
      push('lenticular-cloud', 0.85, weather.dominantCloudKind);
    }
    if (weather.fogIntensity >= 0.15) {
      const aboveFog = sight.groundHeightM - sight.minHeightM > weather.fogDepthM * 0.6 || weather.visibilityM >= 500;
      if (aboveFog) push('valley-fog', clamp(weather.fogIntensity, 0.35, 1), `${Math.round(weather.fogDepthM)} m valley mist`);
    }
    if (light && weather.rainRateMmH >= 0.2 && light.solarElevationDeg > 2 && light.solarElevationDeg < 42 && light.crossLightDeg >= 115) {
      push('rainbow-light', smoothstep01(0.2, 4, weather.rainRateMmH), `rain (${weather.rainRateMmH.toFixed(1)} mm/h) opposite low sun`);
    }
    if (weather.upperCloudStrength >= 0.2 && (!light || (light.solarElevationDeg <= 2 && light.solarElevationDeg >= -16))) {
      push('upper-clouds', weather.upperCloudStrength, 'twilight upper-atmosphere clouds');
    }
    if (weather.dustStormActive || weather.haboobWall >= 0.25) {
      push('dust-wall', Math.max(weather.haboobWall, weather.dustStormActive ? 0.65 : 0), 'windborne dust wall');
    }
  }

  if (water && water.surfaceSeenShare > 0.12 && !water.standUnderWater) {
    if (water.waveHeightM <= 0.30 && water.clearnessM >= 3 && sight.reliefM >= 45) {
      const mirror = smoothstep01(0.35, 0.05, water.waveHeightM) * smoothstep01(3, 14, water.clearnessM);
      push('water-mirror', Math.max(0.45, mirror), `calm clear ${water.bodyKind} reflecting relief`);
    }
    if (water.waveHeightM >= 1.5 && water.foamShare >= 0.10) {
      push('breaking-surf', smoothstep01(1.5, 4.5, water.waveHeightM), `${water.waveHeightM.toFixed(1)} m breaking surf`);
    }
    if ((water.flowSpeedMS >= 2.0 || (water.dischargeM3S >= 10 && sight.incisionM >= 30)) && sight.reliefM >= 30) {
      push('rapids-falls', smoothstep01(1.5, 6, Math.max(water.flowSpeedMS, sight.incisionM / 20)), `incised ${water.bodyKind} flow`);
    }
    if (water.iceCoverShare >= 0.10 && water.iceCoverShare <= 0.90) {
      push('ice-edge', 1 - Math.abs(water.iceCoverShare - 0.5) * 1.5, `${Math.round(water.iceCoverShare * 100)}% ice cover edge`);
    }
  }

  if (sight.passageCount > 0) {
    push('rock-passage', Math.min(1, 0.75 + 0.15 * sight.passageCount), `${sight.passageCount} rock opening${sight.passageCount > 1 ? 's' : ''}`);
  }

  if (age) {
    if (age.ageGyr !== null && age.ageGyr < 0.5) push('young-world', smoothstep01(0.5, 0.05, age.ageGyr), `world age ${age.ageGyr.toFixed(2)} Gyr`);
    if (age.phase === 'dying') push('dying-star', 0.85, age.stage);
  }

  return events.sort((a, b) => (b.strength * EVENT_CATALOGUE[b.kind].weight) - (a.strength * EVENT_CATALOGUE[a.kind].weight));
}

function scoreRare(events: readonly RareEvent[]): number {
  let remaining = 1;
  for (const event of events) {
    const weighted = clamp(event.strength * EVENT_CATALOGUE[event.kind].weight, 0, 1);
    remaining *= 1 - 0.72 * weighted;
  }
  return clamp(1 - remaining, 0, 1);
}

function scoreDepth(
  obs: ViewObservation,
  lens: ViewLens,
): { score: number; clearanceGate: number; detail: string } {
  const { sight, water, light, weather, things } = obs;
  const standDry = !water?.standUnderWater && sight.eyeHeightAboveGroundM >= FRAMING_RULES.minStandHeightM;
  const thingClear = things ? 1 - 0.75 * clamp(things.obstructionShare, 0, 1) : 1;
  const clearanceGate = standDry ? smoothstep01(0.05, GEOMETRY_RULES.minClearanceShare, sight.clearanceShare) * thingClear : 0;

  const spanRatio = Math.max(sight.farVisibleM, 1) / Math.max(sight.nearAnchorM, 4);
  const decades = Math.log10(Math.max(spanRatio, 1));
  const planeScore = smoothstep01(GEOMETRY_RULES.minDistanceDecades, GEOMETRY_RULES.idealDistanceDecades, decades);
  const backdropScore = smoothstep01(GEOMETRY_RULES.minAngularSpanRad, GEOMETRY_RULES.idealAngularSpanRad, sight.verticalSpanRad);

  const lateralScore = clamp(sight.lateralFramingShare, 0, 1);
  const waterLead = water && !water.standUnderWater && water.surfaceSeenShare > 0.10 ? smoothstep01(0.10, 0.45, water.surfaceSeenShare) : 0;
  const scaleCues = things ? smoothstep01(0, 4, things.foregroundScaleCount) : 0;
  const aerialBonus = light?.transmission !== null && light?.transmission !== undefined
    ? smoothstep01(LIGHT_RULES.minVisibleTransmission, LIGHT_RULES.idealMinTransmission, light.transmission) *
      (1 - 0.25 * smoothstep01(LIGHT_RULES.idealMaxTransmission, 1, light.transmission))
    : 0.75;
  const framingScore = clamp(0.45 * lateralScore + 0.35 * waterLead + 0.20 * Math.max(scaleCues, aerialBonus * 0.5), 0, 1);

  let visibilityGate = 1;
  if (weather) {
    const fogBelowStand = weather.fogIntensity > 0.15 && sight.groundHeightM - sight.minHeightM > weather.fogDepthM * 0.8;
    const neededM = Math.min(sight.targetDistanceM, 2500) * GEOMETRY_RULES.visibilityClearFactor;
    if (!fogBelowStand && neededM > 0) {
      visibilityGate = 0.25 + 0.75 * smoothstep01(neededM * 0.2, neededM, weather.visibilityM);
    }
  }
  if (light?.transmission !== null && light?.transmission !== undefined && light.transmission < LIGHT_RULES.minVisibleTransmission) {
    visibilityGate *= smoothstep01(0.01, LIGHT_RULES.minVisibleTransmission, light.transmission);
  }

  const raw = clamp(0.45 * planeScore + 0.35 * backdropScore + 0.20 * framingScore, 0, 1);
  const score = clamp(clearanceGate * visibilityGate * lens.fitScore * raw, 0, 1);
  const detail = `sightline ${Math.round(sight.nearAnchorM)} m to ${Math.round(sight.farVisibleM)} m, ${(sight.verticalSpanRad * DEG_PER_RAD).toFixed(1)} deg vertical span`;
  return { score, clearanceGate, detail };
}

function summarizeReason(
  standKind: StandKind,
  sight: SightProfile,
  lens: ViewLens,
  light: LightObservation | null,
  water: WaterObservation | null,
  events: readonly RareEvent[],
): string {
  const parts: string[] = [];
  if (sight.reliefM >= 150) {
    const slopeDeg = Math.round(Math.asin(clamp(sight.peakSlopeSin, 0, 1)) * DEG_PER_RAD);
    parts.push(`${Math.round(sight.reliefM)} m relief (${slopeDeg} deg slope) from ${standKind}`);
  } else {
    parts.push(`${Math.round(sight.reliefM)} m local relief from ${standKind}`);
  }
  if (water && water.surfaceSeenShare > 0.12 && !water.standUnderWater) {
    parts.push(`across ${water.bodyKind}`);
  }
  if (light) {
    parts.push(`${light.solarElevationDeg.toFixed(0)} deg sun at ${Math.round(light.crossLightDeg)} deg cross-light`);
  }
  if (events.length > 0) {
    parts.push(events.slice(0, 2).map(event => event.label.toLowerCase()).join(' and '));
  }
  parts.push(`${Math.round(lens.focalLengthMm)} mm lens`);
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function scoreObservation(obs: ViewObservation): ScoredView {
  const events = detectEvents(obs);
  const rare = scoreRare(events);
  const hasSkyDrama = events.some(event =>
    event.kind === 'storm-front' || event.kind === 'lightning' || event.kind === 'lenticular-cloud' ||
    event.kind === 'upper-clouds' || event.kind === 'rainbow-light' || event.kind === 'giant-in-sky');
  const hasNightEvent = events.some(event =>
    event.kind === 'upper-clouds' || event.kind === 'lightning' || event.kind === 'giant-in-sky');

  const lens = chooseLens(obs.sight.verticalSpanRad, hasSkyDrama, obs.requestedFovYDeg);
  const standKind = classifyStand(obs.sight, obs.water);
  const shapeOut = scoreShape(obs.sight, obs.water);
  const depthOut = scoreDepth(obs, lens);
  const lightOut = obs.light ? scoreLight(obs.light, obs.weather, hasNightEvent) : null;

  const activeWeight = VIEW_WEIGHTS.shape + VIEW_WEIGHTS.depth + VIEW_WEIGHTS.rare + (lightOut ? VIEW_WEIGHTS.light : 0);
  const weightedSum =
    VIEW_WEIGHTS.shape * shapeOut.score +
    VIEW_WEIGHTS.depth * depthOut.score +
    VIEW_WEIGHTS.rare * rare +
    (lightOut ? VIEW_WEIGHTS.light * lightOut.score : 0);
  const viability = Math.min(1, depthOut.clearanceGate / 0.35);
  const total = Math.round(clamp((weightedSum / activeWeight) * viability, 0, 1) * 1000) / 1000;

  const score: ScoreBreakdown = {
    total,
    light: lightOut ? Math.round(lightOut.score * 1000) / 1000 : null,
    depth: Math.round(depthOut.score * 1000) / 1000,
    shape: Math.round(shapeOut.score * 1000) / 1000,
    rare: Math.round(rare * 1000) / 1000,
    liked: total >= VIEW_WEIGHTS.likedThreshold,
  };

  const causes: ViewCause[] = [
    { factor: 'shape', score: score.shape, reading: `${Math.round(obs.sight.reliefM)} m`, detail: shapeOut.detail },
    { factor: 'depth', score: score.depth, reading: `${Math.round(obs.sight.farVisibleM)} m`, detail: depthOut.detail },
    {
      factor: 'light',
      score: score.light,
      reading: obs.light ? `${obs.light.solarElevationDeg.toFixed(1)} deg` : 'not in yet',
      detail: lightOut ? lightOut.detail : 'Light face unavailable for this score',
    },
    {
      factor: 'rare',
      score: score.rare,
      reading: events.length ? `${events.length} active` : 'none',
      detail: events.length ? events.map(event => `${event.label}: ${event.detail}`).join('; ') : 'No rare event active at this hour',
    },
    {
      factor: 'stand',
      score: Math.round(depthOut.clearanceGate * 1000) / 1000,
      reading: standKind,
      detail: `Eye ${obs.sight.eyeHeightAboveGroundM.toFixed(1)} m above ground, clearance ${Math.round(obs.sight.clearanceShare * 100)}%`,
    },
    {
      factor: 'lens',
      score: Math.round(lens.fitScore * 1000) / 1000,
      reading: `${Math.round(lens.focalLengthMm)} mm (${lens.fovYDeg.toFixed(1)} deg)`,
      detail: `Subject fills ${Math.round(lens.subjectFillShare * 100)}% of vertical frame`,
    },
  ];

  const reason = summarizeReason(standKind, obs.sight, lens, obs.light, obs.water, events);
  return { standKind, lens, score, events, causes, reason };
}

export function crossLightAngleDeg(forwardTangent: Vec3, sunTangent: Vec3): number {
  const cosAngle = clamp(dot(forwardTangent, sunTangent), -1, 1);
  return Math.acos(cosAngle) * DEG_PER_RAD;
}

export function hourSummary(
  moment: ViewHour['moment'],
  offsetS: number,
  solarElevationDeg: number | null,
  crossLightDeg: number | null,
  localSolarHour: number | null,
): ViewHour {
  return {
    moment,
    offsetS: Math.round(offsetS),
    localSolarHour: localSolarHour === null ? null : Math.round(localSolarHour * 100) / 100,
    solarElevationDeg: solarElevationDeg === null ? null : Math.round(solarElevationDeg * 100) / 100,
    crossLightDeg: crossLightDeg === null ? null : Math.round(crossLightDeg * 100) / 100,
    dayPart: dayPartFor(solarElevationDeg, localSolarHour),
  };
}
