import { clamp, TAU } from '../../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../../core/result';
import type { Kelvin, Metres, Radians, UnitInterval, WattsPerM2 } from '../../../../core/units';
import { bit, hash, sat, smooth } from '../patterns/lib.ts';
import { blendRockProfiles, CRAG_PROFILES, type RockMaterialId, type RockProfile } from '../crags/rock-profiles';

export type TectonicEdge = 'none' | 'spreading' | 'sinking' | 'sliding' | 'meeting';

export interface WorldRockHistory {
  readonly heightM: Metres;
  readonly wallHeightM: Metres;
  readonly wallLengthM: Metres;
  readonly slopeTan: number;
  readonly looseM: Metres;
  readonly incisionM: Metres;
  readonly flowM3S: number;
  readonly edge: TectonicEdge;
  readonly edgeM: Metres;
  readonly heatWm2: WattsPerM2;
  readonly crustMyr: number;
  readonly continental: boolean;
  readonly nearVent: boolean;
  readonly rockId: string;
  readonly minerals?: Readonly<Record<string, number>>;
  readonly annualRainMYr: number;
  readonly rainMmH: number;
  readonly relativeHumidity: UnitInterval;
  readonly wetShare: UnitInterval;
  readonly kelvin: Kelvin;
  readonly snowCover: UnitInterval;
  readonly isSea: boolean;
  readonly seaLevelM: Metres;
  readonly windSpeedMS: number;
  readonly ageKyr?: number;
}

export interface StrataSpec {
  readonly bedThicknessM: Metres;
  readonly uneven: UnitInterval;
  readonly massiveShare: UnitInterval;
  readonly dipSlope: number;
  readonly dipAzimuthRad: Radians;
  readonly foldAmpM: Metres;
  readonly foldWaveM: Metres;
  readonly eatenShare: UnitInterval;
  readonly backM: Metres;
  readonly raggedM: Metres;
}

export interface JointSpec {
  readonly wideRatio: number;
  readonly longRatio: number;
  readonly strikeRad: readonly [Radians, Radians];
  readonly angleRad: Radians;
  readonly openM: Metres;
  readonly wearM: Metres;
  readonly order: UnitInterval;
  readonly standVertical: boolean;
}

export interface ColumnSpec {
  readonly enabled: boolean;
  readonly widthM: Metres;
  readonly uneven: UnitInterval;
  readonly pieceRatio: number;
  readonly openM: Metres;
  readonly wearM: Metres;
  readonly coolingDepthM: Metres;
  readonly bandSpacingM: Metres;
  readonly tierHeightM: Metres;
}

export interface FaultScarpSpec {
  readonly active: boolean;
  readonly throwM: Metres;
  readonly gapeM: Metres;
  readonly ageKyr: number;
  readonly lean: number;
  readonly hardShare: UnitInterval;
  readonly damageWidthM: Metres;
  readonly apronReachM: Metres;
  readonly alongOffsetM: Metres;
}

export interface FacetSpec {
  readonly scalesM: readonly [Metres, Metres, Metres, Metres];
  readonly lean: number;
  readonly step: number;
  readonly roughM: Metres;
  readonly freshFacets: UnitInterval;
}

export interface CragMassSpec {
  readonly share: UnitInterval;
  readonly bigBlockM: Metres;
  readonly order: UnitInterval;
  readonly keep: UnitInterval;
  readonly luck: UnitInterval;
  readonly calm: number;
  readonly chipShare: UnitInterval;
  readonly benchScaleM: Metres;
}

export interface ScreeSpec {
  readonly reposeTan: number;
  readonly apronHeightM: Metres;
  readonly apronReachM: Metres;
  readonly sizesM: readonly [Metres, Metres, Metres];
  readonly jointSpacingM: Metres;
  readonly totalStoneCover: UnitInterval;
  readonly coverAtFoot: UnitInterval;
  readonly wearShare: UnitInterval;
  readonly roughM: Metres;
  readonly soilRiseShare: UnitInterval;
}

export interface WeatheringSpec {
  readonly wetShare: UnitInterval;
  readonly rainRateFactor: UnitInterval;
  readonly annualRainMYr: number;
  readonly lichenAffinity: UnitInterval;
  readonly dryOchreStrength: UnitInterval;
  readonly snowShare: UnitInterval;
  readonly shoreActive: boolean;
  readonly seaLevelM: Metres;
  readonly shoreWetHeightM: Metres;
  readonly notchDepthM: Metres;
  readonly notchHeightM: Metres;
  readonly kelvin: Kelvin;
  readonly drainageShare: UnitInterval;
}

export interface RockWallCause {
  readonly stage: 'crust' | 'lithology' | 'structure' | 'erosion' | 'climate' | 'scree';
  readonly summary: string;
  readonly values: Readonly<Record<string, number | string>>;
}

export interface RockFaceRecord {
  readonly seed: number;
  readonly address: string;
  readonly materialId: RockMaterialId;
  readonly profileId: string;
  readonly wallHeightM: Metres;
  readonly wallLengthM: Metres;
  readonly baseHeightM: Metres;
  readonly strata: StrataSpec;
  readonly joints: JointSpec;
  readonly columns: ColumnSpec;
  readonly scarp: FaultScarpSpec;
  readonly facets: FacetSpec;
  readonly crag: CragMassSpec;
  readonly scree: ScreeSpec;
  readonly weathering: WeatheringSpec;
  readonly causes: readonly RockWallCause[];
}

export type RockFaceFault =
  | { readonly kind: 'outside-law'; readonly law: string; readonly says: string }
  | { readonly kind: 'part-not-in-yet'; readonly what: string };

const PROFILE_KEYS = new Set(Object.keys(CRAG_PROFILES));

function mineralShare(minerals: Readonly<Record<string, number>> | undefined, names: readonly string[]): number {
  if (!minerals) return 0;
  let total = 0;
  for (const name of names) total += Math.max(0, minerals[name] ?? 0);
  return total;
}

function chooseProfile(history: WorldRockHistory, seed: number): { profile: RockProfile; reason: string } {
  const lower = history.rockId.toLowerCase();
  const basaltic = mineralShare(history.minerals, ['basalt', 'olivine', 'pyroxene', 'plagioclase'])
    + (lower.includes('basalt') || lower.includes('lava') ? 0.8 : 0);
  const carbonate = mineralShare(history.minerals, ['calcite', 'dolomite', 'chalk', 'limestone'])
    + (lower.includes('limestone') || lower.includes('chalk') || lower.includes('carbonate') ? 0.8 : 0);
  const sandy = mineralShare(history.minerals, ['sandstone', 'quartz', 'haematite'])
    + (lower.includes('sandstone') || lower.includes('redrock') ? 0.8 : 0);
  const foliated = mineralShare(history.minerals, ['slate', 'schist', 'mica', 'muscovite', 'biotite', 'illite'])
    + (lower.includes('schist') || lower.includes('slate') || lower.includes('metamorphic') ? 0.8 : 0);
  const granitic = mineralShare(history.minerals, ['orthoclase', 'albite', 'quartz'])
    + (lower.includes('granite') || lower.includes('gneiss') || lower.includes('pluton') ? 0.8 : 0);
  const frozen = history.kelvin < 252 && (lower.includes('ice') || history.snowCover > 0.92);

  if (frozen) return { profile: CRAG_PROFILES.ice!, reason: 'cryogenic wall below 252 K' };

  const volcanicCue = (history.nearVent ? 0.95 : 0)
    + smooth(0.11, 0.24, history.heatWm2) * 0.75
    + (history.edge === 'spreading' ? 0.45 : 0)
    + (history.continental ? 0 : 0.35);
  const tectonicFoldCue = (history.edge === 'meeting' || history.edge === 'sinking' ? 0.85 : 0)
    * smooth(2.5e5, 2e4, Math.max(0, history.edgeM))
    + (history.edge === 'meeting' ? 0.35 : 0);
  const coastCue = (history.isSea || Math.abs(history.heightM - history.seaLevelM) < 45)
    && history.heightM - history.seaLevelM < 120;
  const canyonCue = smooth(15, 110, history.incisionM) * (history.continental ? 1 : 0.4);

  if (volcanicCue + basaltic > 1.05) {
    const base = CRAG_PROFILES.basalt!;
    const blended = carbonate > 0.25 ? blendRockProfiles(base, CRAG_PROFILES.limestone!, 0.2) : base;
    return { profile: blended, reason: 'volcanic cooling crust and mafic mineralogy' };
  }
  if (tectonicFoldCue + foliated > 0.95) {
    const base = CRAG_PROFILES.schist!;
    const blended = granitic > 0.45 ? blendRockProfiles(base, CRAG_PROFILES.granite!, 0.22) : base;
    return { profile: blended, reason: 'convergent plate shortening and foliated crust' };
  }
  if (canyonCue > 0.45 && (sandy >= carbonate || lower.includes('sand'))) {
    const base = CRAG_PROFILES.sandstone!;
    const blended = carbonate > 0.3 ? blendRockProfiles(base, CRAG_PROFILES.beddedLimestone!, 0.35) : base;
    return { profile: blended, reason: 'fluvial incision cutting layered clastic beds' };
  }
  if (coastCue && carbonate + 0.35 >= granitic && basaltic < 0.6) {
    const base = CRAG_PROFILES.chalk!;
    const blended = blendRockProfiles(base, CRAG_PROFILES.beddedLimestone!, 0.35 * bit(hash(seed, 3, 19), 0));
    return { profile: blended, reason: 'coastal marine carbonate cliff exposed to wave cutting' };
  }
  if (granitic > Math.max(carbonate, sandy, basaltic) + 0.1) {
    return { profile: CRAG_PROFILES.granite!, reason: 'plutonic intrusive bedrock with wide master joints' };
  }
  if (sandy > carbonate + 0.1) {
    return { profile: CRAG_PROFILES.sandstone!, reason: 'layered clastic beds with differential erosion' };
  }
  if (carbonate > 0.25 || canyonCue > 0.25) {
    const mixBed = sat(0.35 + 0.55 * canyonCue + 0.2 * bit(hash(seed, 5, 23), 0));
    return {
      profile: blendRockProfiles(CRAG_PROFILES.limestone!, CRAG_PROFILES.beddedLimestone!, mixBed),
      reason: 'bedded carbonate strata with karstic joints',
    };
  }
  if (PROFILE_KEYS.has(lower)) {
    return { profile: CRAG_PROFILES[lower]!, reason: `bedrock composition ${lower}` };
  }
  const pick = bit(hash(seed, Math.round(history.crustMyr), 29), 0);
  const fallback = pick < 0.35 ? CRAG_PROFILES.beddedLimestone! : pick < 0.7 ? CRAG_PROFILES.granite! : CRAG_PROFILES.sandstone!;
  return { profile: fallback, reason: 'continental bedrock from crustal age and relief' };
}

export function rockFaceFromHistory(
  seed: number,
  address: string,
  history: WorldRockHistory,
): Result<RockFaceRecord, RockFaceFault> {
  if (!Number.isFinite(seed) || !Number.isFinite(history.wallHeightM) || !(history.wallHeightM > 0) ||
      !Number.isFinite(history.wallLengthM) || !(history.wallLengthM > 0) ||
      !Number.isFinite(history.heightM) || !Number.isFinite(history.kelvin) || !(history.kelvin > 0)) {
    return failed({
      kind: 'outside-law',
      law: 'rock-face-history',
      says: 'Supply finite positive wall height, wall length, temperature in kelvin, and finite elevation and seed.',
    });
  }

  const h0 = hash(seed, Math.round(history.heightM * 0.1), 101);
  const h1 = hash(seed, Math.round(history.wallHeightM * 0.5), 103);
  const { profile, reason } = chooseProfile(history, seed);

  const wallScale = clamp(history.wallHeightM / 80, 0.35, 3.5);
  const bedThicknessM = profile.standVertical
    ? clamp(profile.bedThicknessM * (0.85 + 0.30 * bit(h0, 0)), 0.8, 3.8)
    : clamp(profile.bedThicknessM * (0.82 + 0.36 * bit(h0, 0)) * Math.sqrt(Math.max(0.55, wallScale)), 0.24, 4.5);

  const tectonicShortening = (history.edge === 'meeting' ? 1.0 : history.edge === 'sinking' ? 0.7 : history.edge === 'sliding' ? 0.35 : 0)
    * smooth(3.5e5, 1.5e4, Math.max(0, history.edgeM));
  const foldAmpM = profile.foldAmpM > 0
    ? profile.foldAmpM * (0.65 + 0.7 * tectonicShortening) * clamp(history.wallHeightM / 250, 0.35, 2.2)
    : tectonicShortening > 0.55
      ? 18 * (tectonicShortening - 0.5) * clamp(history.wallHeightM / 200, 0.3, 2.0)
      : 0;
  const foldWaveM = clamp(profile.foldWaveM * (0.75 + 0.5 * bit(h0, 10)), 35, 600);
  const dipSlope = clamp(profile.dipSlope + 0.25 * tectonicShortening + 0.08 * (bit(h0, 20) - 0.5), 0.01, 0.85);
  const dipAzimuthRad = bit(h1, 0) * TAU;

  const isVolcanicColumns = profile.columnWidthM > 0 || history.nearVent || (history.edge === 'spreading' && history.heatWm2 > 0.12);
  // source: Goehring & Morris (2008) basalt column diameter scales linearly with cooling front depth (~0.12 * coolingDepthM)
  const coolingDepthM = clamp(3.2 + 9.5 * smooth(0.06, 0.35, history.heatWm2) * smooth(12, 85, history.wallHeightM) + 2.2 * bit(h1, 10), 2.8, 16);
  const columnWidthM = isVolcanicColumns ? clamp(0.12 * coolingDepthM, 0.38, 2.0) : 0;
  // source: Goehring & Morris (2008) striae band height scales with column width (~0.17 * widthM)
  const bandSpacingM = isVolcanicColumns ? 0.17 * columnWidthM : 0;
  const tierHeightM = isVolcanicColumns && history.wallHeightM > 18 ? clamp(16 + 10 * bit(h1, 20), 14, 28) : 0;

  const faultActive = history.edge !== 'none' && history.edgeM < 1.8e5;
  const scarpThrowM = faultActive
    ? clamp(history.wallHeightM * 0.38 * (0.55 + 0.7 * bit(h0, 5)), 1.5, Math.min(history.wallHeightM * 0.75, 180))
    : 0;
  const scarpGapeM = faultActive && history.edge === 'spreading'
    ? clamp(0.08 * scarpThrowM + 0.4 * bit(h1, 5), 0.15, 6.0)
    : 0;
  const ageKyr = history.ageKyr ?? clamp(Math.max(0.5, history.crustMyr * (history.edge === 'none' ? 18 : 1.8)), 0.5, 800);
  const hardShare = clamp(1 - 0.5 * profile.eatenShare - 0.3 * sat(history.looseM / 6), 0.2, 0.96);
  // source: Faulkner et al. (2011) fault damage zone scales with displacement
  const damageWidthM = faultActive ? 0.18 * scarpThrowM + 1.5 : 0;
  // source: Hanks et al. (1984) scarp slope relaxes with age and erodibility
  const scarpLean = faultActive ? clamp(0.06 + 0.16 * (1 - hardShare) + 0.08 * smooth(2, 120, ageKyr), 0.04, 0.45) : 0.08;

  const shoreActive = history.isSea || (history.heightM - history.seaLevelM <= 35 && history.heightM - history.seaLevelM >= -8);
  // source: legacy rock-look/rock-look.md sea notch depth 0.56-1.22 m, MarLIN tidal lichen belts
  const waveEnergy = clamp(0.4 + 0.05 * history.windSpeedMS, 0.35, 1.4);
  const notchDepthM = shoreActive ? clamp((0.56 + 0.66 * (0.4 + 0.6 * profile.eatenShare)) * waveEnergy, 0.4, 1.65) : 0;
  const notchHeightM = shoreActive ? clamp(1.3 + 0.9 * waveEnergy, 1.1, 3.2) : 0;
  const shoreWetHeightM = shoreActive ? clamp(0.45 + 0.55 * waveEnergy, 0.45, 1.35) : 0;

  const bigFacetM = clamp(Math.min(profile.maxBlockM, history.wallHeightM * 0.22), 2.4, 60);
  const midFacetM = bigFacetM * 0.28;
  const smallFacetM = clamp(midFacetM * 0.24, 0.22, 3.2);
  const microFacetM = clamp(smallFacetM * 0.22, 0.035, 0.45);

  // source: Bithell et al. (2014) dry talus angle of repose ~35 deg (tan 0.70)
  const reposeTan = clamp(profile.reposeTan, 0.55, 0.78);
  const screeHeightM = clamp(
    history.wallHeightM * (0.14 + 0.20 * (1 - hardShare) + 0.08 * smooth(20, 250, history.wallHeightM))
      * (shoreActive ? 0.42 : 1.0),
    0.8,
    Math.min(history.wallHeightM * 0.46, 140),
  );
  const screeReachM = screeHeightM / reposeTan + 4;
  // source: Verdian et al. (2021) talus block sizes follow cliff joint spacing directly
  const jointSpacingsM = isVolcanicColumns
    ? [columnWidthM, columnWidthM, columnWidthM * (profile.columnPieceRatio || 1.5)]
    : [bedThicknessM, bedThicknessM * profile.jointWideRatio, bedThicknessM * profile.jointLongRatio].sort((a, b) => a - b);
  const jointSpacingM = clamp(jointSpacingsM[1]!, 0.08, 3.0);
  const maxStoneM = clamp(0.45 * jointSpacingsM[2]! + 0.35 * jointSpacingM, 0.35, 3.0);
  const midStoneM = clamp(0.62 * jointSpacingM, 0.16, maxStoneM * 0.65);
  const fineStoneM = clamp(0.48 * jointSpacingsM[0]!, 0.07, midStoneM * 0.62);
  // source: Golombek et al. (2021) total fractional stone cover k in 0.05..0.40 on rocky aprons
  const totalStoneCover = clamp(shoreActive ? 0.24 : 0.28 + 0.12 * (1 - hardShare), 0.08, 0.40);

  const cragShare = isVolcanicColumns
    ? 0
    : foldAmpM > 0 || history.wallHeightM >= 320
      ? 1.0
      : !profile.standVertical && history.wallHeightM >= 95
        ? clamp(smooth(80, 260, history.wallHeightM) * 0.45, 0, 0.5)
        : 0;
  const benchScaleM = isVolcanicColumns || profile.standVertical || history.wallHeightM < 28
    ? 0
    : clamp(Math.max(4.5 * bedThicknessM, history.wallHeightM * 0.08), 5.0, 28.0);
  const drainageShare = sat(0.25 + 0.45 * smooth(0.25, 2.2, history.annualRainMYr) + 0.35 * smooth(0.1, 15, history.flowM3S));
  const rainRateFactor = sat(0.12 * smooth(0.5, 2.5, history.annualRainMYr) + 0.88 * smooth(0.1, 6.0, history.rainMmH));
  const effectiveWetShare = sat(Math.max(history.wetShare * 0.45, 0.85 * smooth(0.1, 6.0, history.rainMmH)));
  const snowShare = sat(history.snowCover * smooth(277, 268, history.kelvin));

  const causes: RockWallCause[] = [
    {
      stage: 'crust',
      summary: `${history.edge} crust (${Math.round(history.crustMyr)} Myr, heat ${history.heatWm2.toFixed(2)} W/m^2)`,
      values: { edge: history.edge, edgeM: Math.round(history.edgeM), heatWm2: Number(history.heatWm2.toFixed(3)), crustMyr: Math.round(history.crustMyr) },
    },
    {
      stage: 'lithology',
      summary: `${profile.id} (${profile.materialId}) from ${reason}`,
      values: { profile: profile.id, material: profile.materialId, bedThicknessM: Number(bedThicknessM.toFixed(2)) },
    },
    {
      stage: 'structure',
      summary: isVolcanicColumns
        ? `cooling columns ${columnWidthM.toFixed(2)} m wide in ${tierHeightM.toFixed(0)} m tiers`
        : foldAmpM > 0
          ? `folded beds (amplitude ${foldAmpM.toFixed(1)} m, wave ${foldWaveM.toFixed(0)} m, dip ${(Math.atan(dipSlope) * 180 / Math.PI).toFixed(1)} deg)`
          : `jointed beds dipping ${(Math.atan(dipSlope) * 180 / Math.PI).toFixed(1)} deg, ${faultActive ? `fault scarp throw ${scarpThrowM.toFixed(1)} m` : 'no active scarp'}`,
      values: {
        dipDeg: Number((Math.atan(dipSlope) * 180 / Math.PI).toFixed(1)),
        foldAmpM: Number(foldAmpM.toFixed(1)),
        columnWidthM: Number(columnWidthM.toFixed(2)),
        scarpThrowM: Number(scarpThrowM.toFixed(1)),
      },
    },
    {
      stage: 'erosion',
      summary: shoreActive
        ? `coastal wave notch ${notchDepthM.toFixed(2)} m deep and four facet sizes (${microFacetM.toFixed(2)} m to ${bigFacetM.toFixed(1)} m)`
        : `incision ${history.incisionM.toFixed(1)} m and four facet sizes (${microFacetM.toFixed(2)} m to ${bigFacetM.toFixed(1)} m)`,
      values: { incisionM: Number(history.incisionM.toFixed(1)), notchDepthM: Number(notchDepthM.toFixed(2)), bigFacetM: Number(bigFacetM.toFixed(1)), microFacetM: Number(microFacetM.toFixed(3)) },
    },
    {
      stage: 'climate',
      summary: `rain ${history.annualRainMYr.toFixed(2)} m/yr, wetness ${(effectiveWetShare * 100).toFixed(0)}%, lichen ${(profile.lichenAffinity * 100).toFixed(0)}%, snow ${(snowShare * 100).toFixed(0)}%`,
      values: { annualRainMYr: Number(history.annualRainMYr.toFixed(2)), kelvin: Number(history.kelvin.toFixed(1)), wetShare: Number(effectiveWetShare.toFixed(2)), snowShare: Number(snowShare.toFixed(2)) },
    },
    {
      stage: 'scree',
      summary: `banked scree apron ${screeHeightM.toFixed(1)} m high at ${(Math.atan(reposeTan) * 180 / Math.PI).toFixed(1)} deg with stones to ${maxStoneM.toFixed(2)} m`,
      values: { apronHeightM: Number(screeHeightM.toFixed(1)), reposeDeg: Number((Math.atan(reposeTan) * 180 / Math.PI).toFixed(1)), maxStoneM: Number(maxStoneM.toFixed(2)) },
    },
  ];

  return succeeded({
    seed,
    address,
    materialId: profile.materialId,
    profileId: profile.id,
    wallHeightM: history.wallHeightM,
    wallLengthM: history.wallLengthM,
    baseHeightM: history.heightM,
    strata: {
      bedThicknessM,
      uneven: profile.bedUneven,
      massiveShare: profile.massiveShare,
      dipSlope,
      dipAzimuthRad,
      foldAmpM,
      foldWaveM,
      eatenShare: profile.eatenShare,
      backM: clamp(bedThicknessM * (0.14 + 1.65 * profile.eatenShare), 0.12, 3.2),
      raggedM: clamp(bedThicknessM * (profile.standVertical ? 1.20 : 0.45 + 0.75 * (1 - profile.jointOrder)), 0.25, 4.0),
    },
    joints: {
      wideRatio: profile.jointWideRatio,
      longRatio: profile.jointLongRatio,
      strikeRad: profile.jointStrikeRad,
      angleRad: profile.jointAngleRad,
      openM: profile.jointOpenM,
      wearM: profile.wearM,
      order: profile.jointOrder,
      standVertical: profile.standVertical,
    },
    columns: {
      enabled: isVolcanicColumns,
      widthM: columnWidthM,
      uneven: 0.72,
      pieceRatio: profile.columnPieceRatio || 1.5,
      openM: profile.jointOpenM,
      wearM: profile.wearM,
      coolingDepthM,
      bandSpacingM,
      tierHeightM,
    },
    scarp: {
      active: faultActive,
      throwM: scarpThrowM,
      gapeM: scarpGapeM,
      ageKyr,
      lean: scarpLean,
      hardShare,
      damageWidthM,
      apronReachM: screeReachM,
      alongOffsetM: (bit(h1, 15) - 0.5) * history.wallLengthM * 0.2,
    },
    facets: {
      scalesM: [bigFacetM, midFacetM, smallFacetM, microFacetM],
      lean: clamp(0.14 + 0.26 * profile.chipShare + 0.10 * (1 - profile.jointOrder), 0.12, 0.34),
      step: 0.65,
      roughM: profile.roughM,
      freshFacets: profile.freshFacets,
    },
    crag: {
      share: cragShare,
      bigBlockM: clamp(Math.min(profile.maxBlockM, history.wallHeightM * 0.16), 8, 60),
      order: profile.jointOrder,
      keep: profile.cragKeep,
      luck: profile.cragLuck,
      calm: profile.cragCalm,
      chipShare: profile.chipShare,
      benchScaleM,
    },
    scree: {
      reposeTan,
      apronHeightM: screeHeightM,
      apronReachM: screeReachM,
      sizesM: [maxStoneM, midStoneM, fineStoneM],
      jointSpacingM,
      totalStoneCover,
      coverAtFoot: shoreActive ? 0.36 : 0.62,
      wearShare: shoreActive ? 0.12 : 0.05,
      roughM: profile.roughM * 0.8,
      soilRiseShare: shoreActive ? 0.35 : 0.72,
    },
    weathering: {
      wetShare: effectiveWetShare,
      rainRateFactor,
      annualRainMYr: history.annualRainMYr,
      lichenAffinity: profile.lichenAffinity,
      dryOchreStrength: profile.dryOchreStrength,
      snowShare,
      shoreActive,
      seaLevelM: history.seaLevelM,
      shoreWetHeightM,
      notchDepthM,
      notchHeightM,
      kelvin: history.kelvin,
      drainageShare,
    },
    causes,
  });
}

export { proofLandformHistories, type ProofLandformCase } from './proof-histories';
