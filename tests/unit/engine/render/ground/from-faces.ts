import { failed, succeeded, type Result } from '../../../../../src/core/result';
import { gasConstantJMolK } from '../../../../../src/core/physics/constants';
import { PAINT_UM } from '../../../../../src/core/physics/matter/substances/paint';
import type { Bands } from '../../../../../src/core/physics/light/emission/bands';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { touches } from '../../../../../src/universe/address/place-key';
import type { Answer, AnswerFault, Face, Faces, PlaceAsked, Spot, Take } from '../../../../../src/universe/address/faces';
import type { GroundWorldRecord, Rgb } from './records';
import { substanceRgb } from './records';

type ClimateGiven = Faces['climate'] extends Face<infer T> ? T : never;
type WatersGiven = Faces['waters'] extends Face<infer T> ? T : never;
type MineralsGiven = Faces['minerals'] extends Face<infer T> ? T : never;
type WeatherGiven = Faces['weather'] extends Face<infer T> ? T : never;
type LifeGiven = Faces['life'] extends Face<infer T> ? T : never;
type LightGiven = Faces['light'] extends Face<infer T> ? T : never;
type SubstancesGiven = Faces['substances'] extends Face<infer T> ? T : never;

export interface CliffProfileRecord {
  readonly bedThickM: number;
  readonly bedStepM: number;
  readonly dip: readonly [number, number];
  readonly jointSpanM: number;
  readonly jointDepthM: number;
  readonly scarShare: number;
  readonly overhangMaxM: number;
  readonly slopeStart: number;
  readonly slopeFull: number;
  readonly columnSpanM: number;
  readonly slotCut: number;
}

export interface GroundFaceInputs {
  readonly seed: number;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly globalLowM: number;
  readonly globalHighM: number;
  readonly maxSteep: number;
  readonly cliff?: CliffProfileRecord;
}

export interface GroundFaceBundle {
  readonly minerals: MineralsGiven;
  readonly light: LightGiven;
  readonly climate?: ClimateGiven;
  readonly waters?: WatersGiven;
  readonly weather?: WeatherGiven;
  readonly life?: LifeGiven;
  readonly substances?: SubstancesGiven;
  readonly missingOptional: readonly string[];
}

const VISIBLE_BANDS: Bands = { channels: PAINT_UM.map(um => [[um, 1]]), z: 0 };

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

function unitVec3(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 1];
}

function rgbFromSubstance(catalogue: SubstancesGiven | undefined, id: string, fallback: Rgb): Rgb {
  if (catalogue) {
    const read = catalogue.stuff({ id });
    if (read.ok) return substanceRgb(read.value.id, fallback);
  }
  return substanceRgb(id, fallback);
}

async function openOptionalFace<F extends keyof Faces>(
  take: Take,
  name: F,
  asked: PlaceAsked,
): Promise<{ value?: Faces[F] extends Face<infer T> ? T : never; missing?: string }> {
  const face = await take(name);
  if (!face.ok) return { missing: String(name) };
  const opened = await face.value.of(asked);
  if (!opened.ok) return { missing: String(name) };
  return { value: opened.value as Faces[F] extends Face<infer T> ? T : never };
}

export async function openGroundFaces(take: Take, asked: PlaceAsked): Promise<Answer<GroundFaceBundle>> {
  const mineralsFace = await take('minerals');
  if (!mineralsFace.ok) return mineralsFace;
  const minerals = await mineralsFace.value.of(asked);
  if (!minerals.ok) return minerals;

  const lightFace = await take('light');
  if (!lightFace.ok) return lightFace;
  const light = await lightFace.value.of(asked);
  if (!light.ok) return light;

  const [climate, waters, weather, life, substances] = await Promise.all([
    openOptionalFace(take, 'climate', asked),
    openOptionalFace(take, 'waters', asked),
    openOptionalFace(take, 'weather', asked),
    openOptionalFace(take, 'life', asked),
    openOptionalFace(take, 'substances', asked),
  ]);

  const missingOptional = [climate, waters, weather, life, substances]
    .flatMap(entry => (entry.missing ? [entry.missing] : []));

  return succeeded({
    minerals: minerals.value,
    light: light.value,
    climate: climate.value,
    waters: waters.value,
    weather: weather.value,
    life: life.value,
    substances: substances.value,
    missingOptional,
  });
}

export function buildWorldRecordFromFaces(
  bundle: GroundFaceBundle,
  spot: Spot,
  inputs: GroundFaceInputs,
): Answer<GroundWorldRecord> {
  const matter = bundle.minerals.at(spot);
  if (!matter.ok) return matter;

  const beam = bundle.light.incident(spot, VISIBLE_BANDS);
  if (!beam.ok) return beam;

  const climateSample = bundle.climate ? bundle.climate.at(spot) : undefined;
  if (climateSample && !climateSample.ok) return climateSample;

  const waterSample = bundle.waters ? bundle.waters.at(spot) : undefined;
  if (waterSample && !waterSample.ok) return waterSample;

  const windWeather = bundle.weather ? bundle.weather.windMS(spot) : undefined;
  if (windWeather && !windWeather.ok) return windWeather;

  const lifeWeb = bundle.life ? bundle.life.web(spot) : undefined;
  const hasLife = !!(lifeWeb && lifeWeb.ok && lifeWeb.value.species.length > 0);

  const m = matter.value;
  const cl = climateSample?.value;
  const wt = waterSample?.value;

  const pressurePa = m.air.pressurePa;
  const hasAir = pressurePa > 50;
  const tempK = cl?.kelvin ?? cl?.seaLevelKelvin ?? 260;
  // source: standard dry-air molar mass 0.02897 kg/mol when gas mixture is not overridden
  const molarKg = 0.02897;
  const airScaleM = hasAir ? Math.max(1500, Math.min(40000, (gasConstantJMolK * Math.max(tempK, 60)) / Math.max(molarKg * inputs.gravityMS2, 1e-4))) : 0;

  const windVec: Vec3 = windWeather?.value ?? cl?.windMS ?? [0, 0, 0];
  const windSpeedMS = Math.hypot(windVec[0], windVec[1], windVec[2]);
  const windDir: Vec3 = windSpeedMS > 1e-4 ? [windVec[0] / windSpeedMS, windVec[1] / windSpeedMS, windVec[2] / windSpeedMS] : [1, 0, 0];

  const baseRockRgb = rgbFromSubstance(bundle.substances, m.matter.base, [0.30, 0.28, 0.25]);
  const secondRockRgb = rgbFromSubstance(bundle.substances, m.matter.secondary, [0.22, 0.20, 0.17]);
  const coatRgb = rgbFromSubstance(bundle.substances, m.matter.coat, [0.25, 0.22, 0.18]);
  const snowRgb = rgbFromSubstance(bundle.substances, 'fine snow', [0.86, 0.89, 0.91]);
  const iceRgb = rgbFromSubstance(bundle.substances, 'blue ice', [0.36, 0.56, 0.78]);
  const mossRgb = rgbFromSubstance(bundle.substances, 'moss', [0.072, 0.095, 0.035]);
  const strawRgb = rgbFromSubstance(bundle.substances, 'dead leaf', [0.185, 0.150, 0.075]);

  const direct = beam.value.directNmgy;
  const directPeak = Math.max(direct[0], direct[1], direct[2], 1e-6);
  const sunFlux: Rgb = [
    (direct[0] / directPeak) * 5.0,
    (direct[1] / directPeak) * 5.0,
    (direct[2] / directPeak) * 5.0,
  ];
  const sky = beam.value.skyNmgy;
  const skyPeak = Math.max(sky[0], sky[1], sky[2], 1e-6);
  const skyScale = hasAir ? Math.min(0.65, Math.max(0.18, skyPeak / Math.max(directPeak, 1e-4))) : 0;
  const skyHorizon: Rgb = [
    (sky[0] / skyPeak) * skyScale,
    (sky[1] / skyPeak) * skyScale,
    (sky[2] / skyPeak) * skyScale,
  ];
  const skyZenith: Rgb = [skyHorizon[0] * 0.16, skyHorizon[1] * 0.30, Math.min(skyHorizon[2] * 0.65, 0.42)];

  const quartz = m.minerals.quartz ?? 0;
  const dryness = cl?.dryness ?? (hasAir ? 1.5 : 4);
  const duneShare = hasAir ? clamp01(quartz * m.matter.coatShare * clamp01((dryness - 0.8) * 0.7) * clamp01(windSpeedMS / 5)) : 0;
  const snowCover = clamp01(Math.max(cl?.snowCover ?? 0, m.ices.shares.waterIce));
  const iceShare = clamp01(Math.max(cl?.glacierIce ?? 0, wt?.iceCoverShare ?? 0, m.matter.iceShare));
  const lavaCover = clamp01(m.formation.meltFraction * 1.4);
  const lavaTempK = lavaCover > 0.05 ? Math.max(tempK, 1280) : 0;
  const turfCover = hasLife && !wt?.surfacePresent && snowCover < 0.5 && lavaCover < 0.05 ? clamp01((cl?.soilWetness ?? 0.35) * 0.85) : 0;

  const waterLevelM = wt?.surfacePresent ? wt.stillLevelM : -1e9;
  const flowSpeedMS = wt?.flowSpeedMS ?? 0;
  const stoneRoundness = clamp01(flowSpeedMS > 0.1 ? 0.75 : wt?.surfacePresent ? 0.55 : 0.06);
  const midSizeM = Math.max(0.06, Math.min(0.45, m.matter.grainM > 0.02 ? m.matter.grainM : 0.16));

  const cliff = inputs.cliff ?? {
    bedThickM: m.formation.stratum === 'sediment' ? 3.4 : 2.2,
    bedStepM: 0.95 * (0.5 + 0.5 * m.properties.strengthRel),
    dip: [0.05, 0.08] as const,
    jointSpanM: 14,
    jointDepthM: 0.85,
    scarShare: 0.45,
    overhangMaxM: 2.6,
    slopeStart: 0.62,
    slopeFull: 1.0,
    columnSpanM: lavaCover > 0.2 ? 1.1 : 0,
    slotCut: m.formation.stratum === 'sediment' && dryness > 1.8 ? 0.28 : 0,
  };

  return succeeded({
    seed: inputs.seed,
    radiusM: inputs.radiusM,
    gravityMS2: inputs.gravityMS2,
    globalLowM: inputs.globalLowM,
    globalHighM: inputs.globalHighM,
    maxSteep: Math.max(inputs.maxSteep, 1.2),
    windDir,
    windSpeedMS,
    gullyAmpM: hasAir && (cl?.annualRunoffMYr ?? 0) > 0.05 ? 0.28 : 0.08,
    clodAmpM: 0.025,
    hapkeSurge: hasAir ? 0 : 1.35,
    hapkeWidth: hasAir ? 0 : 0.06,
    light: {
      sunDir: unitVec3(beam.value.sun),
      sunRadiusRad: Math.max(beam.value.angularRadiusRad, 0.001),
      sunFlux,
      exposure: hasAir ? 0.68 : 0.54,
      skyZenith,
      skyHorizon,
      airScaleM,
      hazeExtPerM: hasAir ? 1.8e-5 * Math.min(3, Math.max(0.2, pressurePa / 101325)) : 0,
      hazeScaleM: hasAir ? Math.max(800, airScaleM * 0.16) : 1000,
      rayleighPerM: hasAir
        ? [5.802e-6 * Math.min(3, pressurePa / 101325), 13.558e-6 * Math.min(3, pressurePa / 101325), 33.1e-6 * Math.min(3, pressurePa / 101325)]
        : [0, 0, 0],
      miePerM: hasAir ? [1.1e-5, 1.4e-5, 1.8e-5] : [0, 0, 0],
      mieG: 0.75,
      bounceTint: coatRgb,
      cirrus: hasAir ? clamp01((cl?.high ?? 0) * 0.35) : 0,
      airlessHapke: !hasAir,
    },
    rock: {
      ...cliff,
      weatheredRgb: baseRockRgb,
      freshRgb: [Math.min(1, baseRockRgb[0] * 1.25), Math.min(1, baseRockRgb[1] * 1.18), Math.min(1, baseRockRgb[2] * 1.08)],
      stainRgb: [baseRockRgb[0] * 0.22, baseRockRgb[1] * 0.22, baseRockRgb[2] * 0.20],
      secondaryRgb: secondRockRgb,
      roughRock: clamp01(m.matter.roughness),
      roughFresh: clamp01(m.matter.roughness * 0.85),
      rustShare: clamp01(m.formation.oxidation),
      lichenShare: hasLife ? 0.55 : 0,
    },
    cover: {
      soilRgb: coatRgb,
      soilRough: clamp01(Math.max(m.matter.roughness, 0.55)),
      screeRgb: baseRockRgb,
      screeSlopeStart: 0.34,
      sandRgb: coatRgb,
      rippleAmpM: duneShare > 0.1 ? 0.02 : 0,
      rippleWaveM: 0.20,
      slipSlope: 0.58,
      duneShare,
      sandRough: 0.62,
      snowRgb,
      snowCover,
      snowlineM: cl ? Math.max(0, (cl.seaLevelKelvin - 271) / 0.0065) : 9000,
      snowHollowBias: 0.5,
      sunCupM: snowCover > 0.05 ? 0.55 : 0,
      snowRough: 0.40,
      iceShare,
      iceRgb,
      iceRough: 0.20,
      turfRgb: strawRgb,
      turfGreenRgb: mossRgb,
      turfCover,
      tussockHeightM: turfCover > 0.05 ? 0.14 : 0,
      lavaCover,
      lavaTempK,
      crackSpanM: 1.65,
      ropeAmpM: lavaCover > 0.1 ? 0.045 : 0,
      waterLevelM,
      wetBandM: wt?.surfacePresent ? 1.15 : 0,
      flowSpeedMS,
      waterRgb: [0.016, 0.062, 0.075],
      waterRough: 0.045,
    },
    stones: {
      density: clamp01(0.75 * (1 - duneShare * 0.9)),
      midSizeM,
      roundness: stoneRoundness,
      bankStrength: hasAir ? 0.95 : 0.45,
      colorA: baseRockRgb,
      colorB: secondRockRgb,
      sinkMean: 0.30,
      ochreShare: clamp01(m.formation.oxidation * 0.45),
    },
  });
}

export async function groundWorldFromFaces(
  take: Take,
  asked: PlaceAsked,
  spot: Spot,
  inputs: GroundFaceInputs,
): Promise<Answer<GroundWorldRecord>> {
  const opened = await openGroundFaces(take, asked);
  if (!opened.ok) return opened;
  return buildWorldRecordFromFaces(opened.value, spot, inputs);
}

export async function watchGroundChanges(
  take: Take,
  address: string,
  onChanged: () => void,
): Promise<Result<() => void, AnswerFault>> {
  const changesFace = await take('changes');
  if (!changesFace.ok) return changesFace;
  if (!changesFace.value.moved) {
    return failed({ kind: 'part-not-in-yet', what: 'change notifications on changes face' });
  }
  const stop = changesFace.value.moved(moved => {
    if (touches(moved, address)) onChanged();
  });
  return succeeded(stop);
}
