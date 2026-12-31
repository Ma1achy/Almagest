// source: Tickets #169 and #182 reef map fields, CLI/MCP verb, and doctor check
import { solarTemperatureK } from '../../../core/physics/constants';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { byName } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { FISH } from '../fauna/reef/swim';
import type { Vector3 } from '../flora/growth/kit';
import {
  type CoverSummary,
  type HabitatExplanation,
  type SeaCommunityKind,
  type SeaHabitat,
  type ThermalDynamics,
  bleachingAndAgeState,
  coverAtSpot,
  explainHabitat,
  habitatFromReadings,
  patchFromHabitat,
  readHabitatFromFaces,
} from './habitat';
import {
  type CpuImageMetrics,
  buildReefPicture,
  diveLampByBandWm2,
  renderReefPictureCpu,
} from './picture';
import {
  type WorldProofResult,
  buildWorldScenarioShot,
  runThreeWorldProof,
  runWorldProof,
} from './proof';
import { PROOF_WORLDS } from './sea-worlds';
import type { ProofScenarioId } from './views';
import {
  BENTHIC_RECORDS,
  CORAL_RECORDS,
  DRIFTER_RECORDS,
  KELP_RECORD,
  SEAGRASS_RECORD,
  VENT_RECORD,
  organismCatalog,
} from './records';
import { BANDS, FLUO, fluorescenceEmissionSpec } from './stuff';

const KELVIN_ZERO_C = 273.15;
const VISIBLE_THREE_BANDS: Bands = { channels: [[[0.465, 1]], [[0.550, 1]], [[0.610, 1]]], z: 0 };

export interface ReefFieldSite {
  readonly point: { readonly dir?: readonly [number, number, number]; readonly depthM?: number; readonly groundLevel?: number };
  readonly address?: { readonly seed?: number; readonly how?: Common };
}

export type ReefFieldSampler = (site: ReefFieldSite) => number | string | null;

export interface ReefVerbAsk {
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly take: Take;
}

export type ReefVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface ReefDoctorAsk {
  readonly seed: number;
  readonly address: string | null;
  readonly moment: Moment;
  readonly how: Common;
}

export interface ReefDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

function directionFromLatLon(latDeg: number, lonDeg: number): Vec3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), cosLat * Math.sin(lon), Math.sin(lat)];
}

function numericFlag(flags: Readonly<Record<string, string>>, key: string): number | undefined {
  const raw = flags[key];
  if (raw === undefined || raw === '') return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function booleanFlag(flags: Readonly<Record<string, string>>, key: string): boolean {
  const raw = flags[key];
  return raw !== undefined && raw !== '' && raw !== '0' && raw !== 'false';
}

function spotFromFlags(flags: Readonly<Record<string, string>>): Spot {
  const latDeg = numericFlag(flags, 'lat') ?? 0;
  const lonDeg = numericFlag(flags, 'lon') ?? 0;
  const cellM = Math.max(0.1, numericFlag(flags, 'cell') ?? 10);
  return { direction: directionFromLatLon(latDeg, lonDeg), cellM };
}

function estimateGlowWm2(habitat: SeaHabitat, cover: CoverSummary): number {
  if (!habitat.submerged || !habitat.habitable) return 0;
  const lamp = habitat.isNight ? diveLampByBandWm2(1) : habitat.bandIrradianceWm2;
  const greenFluo = fluorescenceEmissionSpec({ fluo: FLUO.green }, lamp, 1);
  let sumWm2 = 0;
  for (let i = 0; i < BANDS; i++) sumWm2 += greenFluo[i]!;
  const coralGlow = sumWm2 * cover.coralCover * 0.45;
  const drifterGlow = cover.community === 'pelagic-drifters' ? 0.08 : 0;
  const ventGlow = cover.ventCover > 0.15 ? 0.04 * cover.ventCover : 0;
  return coralGlow + drifterGlow + ventGlow;
}

async function openFieldHabitatSampler(
  asked: PlaceAsked,
  take: Take,
): Promise<Answer<(site: ReefFieldSite) => { readonly habitat: SeaHabitat; readonly cover: CoverSummary; readonly dynamics: ThermalDynamics } | null>> {
  const watersFace = await take('waters');
  if (!watersFace.ok) return failed(watersFace.error);
  const watersWorld = await watersFace.value.of(asked);
  if (!watersWorld.ok) return failed(watersWorld.error);

  const climateFace = await take('climate');
  const climateWorld = climateFace.ok ? await climateFace.value.of(asked) : undefined;
  const groundFace = await take('ground');
  const groundWorld = groundFace.ok ? await groundFace.value.of(asked) : undefined;
  const lifeFace = await take('life');
  const lifeWorld = lifeFace.ok ? await lifeFace.value.of(asked) : undefined;
  const lightFace = await take('light');
  const lightWorld = lightFace.ok ? await lightFace.value.of(asked) : undefined;

  const lifeStage = lifeWorld?.ok ? lifeWorld.value.evolution?.stage : undefined;
  const baseSeed = byName(1, 'land', asked.address || 'sea');

  return succeeded((site: ReefFieldSite) => {
    const dir = site.point.dir;
    if (!dir) return null;
    const spot: Spot = { direction: [dir[0], dir[1], dir[2]], cellM: 100 };
    const waterRes = watersWorld.value.at(spot);
    if (!waterRes.ok) return null;
    const climateRes = climateWorld?.ok ? climateWorld.value.at(spot) : undefined;
    const groundRes = groundWorld?.ok ? groundWorld.value.at(spot) : undefined;
    const lightRes = lightWorld?.ok ? lightWorld.value.incident(spot, VISIBLE_THREE_BANDS) : undefined;
    const isNight = lightRes?.ok
      ? (lightRes.value.directNmgy[0] + lightRes.value.directNmgy[1] + lightRes.value.directNmgy[2]
        + lightRes.value.skyNmgy[0] + lightRes.value.skyNmgy[1] + lightRes.value.skyNmgy[2]) < 1e-4
      : undefined;
    const seed = site.address?.seed !== undefined ? byName(site.address.seed, 'land', asked.address || 'sea') : baseSeed;
    const imaginedLife = (site.address?.how?.imagined ?? 0) > 0;
    const habitat = habitatFromReadings({
      seed,
      address: asked.address,
      moment: asked.moment,
      water: waterRes.value,
      climate: climateRes?.ok ? climateRes.value : undefined,
      bedNormal: groundRes?.ok ? [groundRes.value.normal[0], groundRes.value.normal[1], groundRes.value.normal[2]] : undefined,
      looseM: groundRes?.ok ? groundRes.value.looseM : undefined,
      rockId: groundRes?.ok ? groundRes.value.rockId : undefined,
      lifeStage,
      isNight,
      imaginedLife,
    });
    const cover = coverAtSpot(habitat);
    const dynamics = bleachingAndAgeState(habitat, seed);
    return { habitat, cover, dynamics };
  });
}

const COMMUNITY_LEGEND: readonly SeaCommunityKind[] = [
  'dry',
  'coral-reef',
  'kelp-forest',
  'seagrass-meadow',
  'hydrothermal-vent',
  'pelagic-drifters',
  'barren-seafloor',
];

const REEF_READS = ['waters', 'climate', 'ground', 'life', 'light', 'substances'] as const;

type OpenedHabitat = {
  readonly habitat: SeaHabitat;
  readonly cover: CoverSummary;
  readonly dynamics: ThermalDynamics;
};

function makeReefField(spec: {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
  readonly range: readonly [number, number] | 'sample';
  readonly finest?: string;
  readonly cost?: string;
  readonly source: string;
  readonly legend?: readonly SeaCommunityKind[];
  readonly pick: (hit: OpenedHabitat) => number | string;
}) {
  return {
    id: spec.id,
    name: spec.name,
    scale: 'ground' as const,
    family: 'generation' as const,
    unit: spec.unit,
    range: spec.range,
    colour: 'linear' as const,
    shape: 'ground' as const,
    finest: spec.finest ?? 'reef spot',
    cost: spec.cost ?? 'one habitat sample per spot',
    state: 'used' as const,
    source: spec.source,
    reads: [],
    faces: REEF_READS,
    ...spec.legend && { legend: spec.legend },
    async from(asked: PlaceAsked, take: Take): Promise<Answer<ReefFieldSampler>> {
      const opened = await openFieldHabitatSampler(asked, take);
      if (!opened.ok) return failed(opened.error);
      return succeeded(site => {
        const hit = opened.value(site);
        return hit ? spec.pick(hit) : null;
      });
    },
  };
}

export const reefFields = [
  makeReefField({
    id: 'ground.reefCover',
    name: 'Coral cover',
    unit: '%',
    range: [0, 100],
    source: 'reef habitat cover model',
    pick: hit => Number((100 * hit.cover.coralCover).toFixed(2)),
  }),
  makeReefField({
    id: 'ground.kelpCover',
    name: 'Kelp cover',
    unit: '%',
    range: [0, 100],
    source: 'reef habitat cover model',
    pick: hit => Number((100 * hit.cover.kelpCover).toFixed(2)),
  }),
  makeReefField({
    id: 'ground.seagrassCover',
    name: 'Seagrass cover',
    unit: '%',
    range: [0, 100],
    source: 'reef habitat cover model',
    pick: hit => Number((100 * hit.cover.seagrassCover).toFixed(2)),
  }),
  makeReefField({
    id: 'ground.reefBleaching',
    name: 'Reef bleaching',
    unit: '%',
    range: [0, 100],
    cost: 'one thermal stress sample per spot',
    source: 'NOAA DHW thermal stress model',
    pick: hit => Number((100 * hit.dynamics.bleachShare).toFixed(2)),
  }),
  makeReefField({
    id: 'ground.ventActivity',
    name: 'Vent activity',
    unit: '%',
    range: [0, 100],
    finest: 'seafloor seam',
    cost: 'one vent check per spot',
    source: 'hydrothermal vent community model',
    pick: hit => Number((100 * hit.cover.ventCover).toFixed(2)),
  }),
  makeReefField({
    id: 'ground.reefZone',
    name: 'Sea floor zone',
    unit: 'kind',
    range: 'sample',
    cost: 'one community classification per spot',
    source: 'emergent marine zonation model',
    legend: COMMUNITY_LEGEND,
    pick: hit => hit.cover.community,
  }),
  makeReefField({
    id: 'ground.reefGlow',
    name: 'Reef glow',
    unit: 'W/m²',
    range: [0, 2],
    cost: 'one spectral emission sample per spot',
    source: 'coral fluorescence and bioluminescence emission',
    pick: hit => Number(estimateGlowWm2(hit.habitat, hit.cover).toFixed(5)),
  }),
];

export interface ReefAtReport {
  readonly address: PlaceKey;
  readonly community: SeaCommunityKind;
  readonly depthM: number;
  readonly warmthC: number;
  readonly salinityGKg: number;
  readonly clearnessM: number;
  readonly lightPct: number;
  readonly flowPct: number;
  readonly slopePct: number;
  readonly sandPct: number;
  readonly coralCoverPct: number;
  readonly kelpCoverPct: number;
  readonly seagrassCoverPct: number;
  readonly ventCoverPct: number;
  readonly roughnessM: number;
  readonly phase: ThermalDynamics['phase'];
  readonly thermalStressDhw: number;
  readonly bleachPct: number;
  readonly ageYears: number;
  readonly glowWm2: number;
  readonly dominantKinds: readonly string[];
  readonly missingFaces: readonly { readonly face: string; readonly reason: string }[];
  readonly lines: readonly string[];
}

export interface ReefKindsReport {
  readonly stonyCorals: readonly { readonly name: string; readonly latin: string; readonly form: string; readonly sizeM: readonly [number, number] }[];
  readonly benthicLife: readonly { readonly name: string; readonly latin: string; readonly guild: string; readonly sizeM: readonly [number, number] }[];
  readonly macroFlora: readonly { readonly name: string; readonly latin: string; readonly depthRangeM: readonly [number, number] }[];
  readonly ventCommunity: typeof VENT_RECORD;
  readonly drifters: typeof DRIFTER_RECORDS;
  readonly fishCount: number;
  readonly imaginedKinds: readonly { readonly name: string; readonly baseDesignId?: string; readonly sizeM: readonly [number, number] }[];
  readonly lines: readonly string[];
}

export interface ReefPictureReport {
  readonly address: PlaceKey;
  readonly community: SeaCommunityKind;
  readonly depthM: number;
  readonly stats: ReturnType<typeof buildReefPicture>['stats'];
  readonly emission: {
    readonly visibleWatts: number;
    readonly nearIrWatts: number;
    readonly fluorescenceWatts: number;
    readonly bioluminescenceWatts: number;
    readonly thermalVentWatts: number;
    readonly lampCount: number;
  };
  readonly imageMetrics?: CpuImageMetrics;
  readonly lines: readonly string[];
}

export type ReefVerbOutput =
  | ReefAtReport
  | (HabitatExplanation & { readonly lines: readonly string[] })
  | ReefKindsReport
  | { readonly worlds: readonly WorldProofResult[]; readonly lines: readonly string[] }
  | ReefPictureReport;

export async function reefAsked(ask: ReefVerbAsk): Promise<Result<ReefVerbOutput, ReefVerbFault>> {
  const action = ask.args[0] ?? 'at';

  if (action === 'kinds') {
    const includeImagined = booleanFlag(ask.flags, 'imagined') || ask.how.imagined > 0;
    const starK = numericFlag(ask.flags, 'star') ?? solarTemperatureK;
    const gravity = numericFlag(ask.flags, 'gravity') ?? 9.81;
    const seed = numericFlag(ask.flags, 'seed') ?? ask.seed;
    const catalog = organismCatalog({
      imaginedLife: includeImagined,
      starWarmthK: starK,
      bestWaterNm: 490,
      gravityMS2: gravity,
      seed,
    });
    const imagined = catalog.filter(k => k.imagined).map(k => ({
      name: k.name,
      ...k.baseDesignId && { baseDesignId: k.baseDesignId },
      sizeM: k.sizeM,
    }));
    const lines = [
      `Reef catalog: ${CORAL_RECORDS.length} stony corals, ${BENTHIC_RECORDS.length} benthic lifeforms, kelp, seagrass, vent life, ${DRIFTER_RECORDS.length} drifters, ${Object.keys(FISH).length} fish plans.`,
      includeImagined
        ? `Imagined relatives enabled (${imagined.length} generated for ${starK} K star, ${gravity} m/s²).`
        : 'Imagined relatives off by default (pass --imagined or enable imagined life).',
    ];
    return succeeded({
      stonyCorals: CORAL_RECORDS.map(c => ({ name: c.name, latin: c.latin, form: c.form, sizeM: c.sizeM })),
      benthicLife: BENTHIC_RECORDS.map(b => ({ name: b.name, latin: b.latin, guild: b.guild, sizeM: b.sizeM })),
      macroFlora: [
        { name: KELP_RECORD.name, latin: KELP_RECORD.latin, depthRangeM: KELP_RECORD.depthRangeM },
        { name: SEAGRASS_RECORD.name, latin: SEAGRASS_RECORD.latin, depthRangeM: SEAGRASS_RECORD.depthRangeM },
      ],
      ventCommunity: VENT_RECORD,
      drifters: DRIFTER_RECORDS,
      fishCount: Object.keys(FISH).length,
      imaginedKinds: imagined,
      lines,
    });
  }

  if (action === 'proof') {
    const worldChoice = ask.flags.world ?? 'all';
    const scenarioFlag = ask.flags.scenario;
    const renderCpu = booleanFlag(ask.flags, 'render');
    const widthPx = Math.max(24, Math.min(320, Math.round(numericFlag(ask.flags, 'width') ?? 72)));
    const heightPx = Math.max(16, Math.min(200, Math.round(numericFlag(ask.flags, 'height') ?? 45)));
    const farM = Math.max(4, Math.min(40, numericFlag(ask.flags, 'far') ?? 8));
    const opts = { renderCpu, widthPx, heightPx, farM };
    const validScenarios: readonly ProofScenarioId[] = [
      'shallow-day',
      'mid-day-healthy',
      'mid-night-glow',
      'mid-day-bleached',
      'mid-day-recovered',
      'deep-day',
      'kelp-wood',
      'seagrass-bank',
      'hydrothermal-vent',
    ];
    if (scenarioFlag && !validScenarios.includes(scenarioFlag as ProofScenarioId)) {
      return failed({ kind: 'usage', say: `Unknown proof scenario '${scenarioFlag}'.` });
    }
    const chosenWorlds = worldChoice === 'all'
      ? PROOF_WORLDS
      : (() => {
          const idx = Number(worldChoice);
          const chosen = Number.isInteger(idx) && idx >= 0 && idx < PROOF_WORLDS.length
            ? PROOF_WORLDS[idx]
            : PROOF_WORLDS.find(w => w.id === worldChoice);
          return chosen ? [chosen] : null;
        })();
    if (!chosenWorlds) {
      return failed({ kind: 'usage', say: `Unknown proof world '${worldChoice}'. Use all, 0, 1, or 2.` });
    }
    const worlds: readonly WorldProofResult[] = scenarioFlag
      ? chosenWorlds.map(world => {
          const full = buildWorldScenarioShot(world, scenarioFlag as ProofScenarioId, opts);
          const { packet: _packet, image: _image, camera: _camera, renderHints: _hints, ...summary } = full;
          const earthCount = organismCatalog({
            imaginedLife: false,
            starWarmthK: world.starWarmthK,
            bestWaterNm: world.bestWaterNm,
            gravityMS2: world.gravityMS2,
            seed: world.seed,
          }).length;
          return {
            world,
            shots: [summary],
            kelpSwayDeltaM: 0,
            earthKindsCount: earthCount,
            imaginedKindsCount: 0,
          };
        })
      : worldChoice === 'all'
        ? runThreeWorldProof(opts)
        : [runWorldProof(chosenWorlds[0]!, opts)];
    const lines = worlds.map(w =>
      `${w.world.id} (${w.world.allSea ? 'all-sea' : 'ocean'}, ${w.world.starWarmthK} K): ${w.shots.length} scenarios, kelp sway ${w.kelpSwayDeltaM.toFixed(2)} m.`,
    );
    return succeeded({ worlds, lines });
  }

  const targetAddress = (ask.args[1] ?? ask.address) as PlaceKey | null;
  if (!targetAddress) {
    return failed({ kind: 'usage', say: 'Give a world address or visit a sea world first (e.g. reef at ADDRESS).' });
  }

  const spot = spotFromFlags(ask.flags);
  const habitatRes = await readHabitatFromFaces(ask.take, { address: targetAddress, moment: ask.moment }, spot, ask.seed, ask.how);
  if (!habitatRes.ok) return failed(habitatRes.error);

  const stressOverride = numericFlag(ask.flags, 'dhw');
  const forceNight = booleanFlag(ask.flags, 'night');
  const habitat: SeaHabitat = {
    ...habitatRes.value,
    ...forceNight && { isNight: true, lightShare: 0 },
    ...stressOverride !== undefined && { stressOverrideDhw: stressOverride },
  };
  const cover = coverAtSpot(habitat);
  const dynamics = bleachingAndAgeState(habitat, habitat.seed);

  if (action === 'why') {
    const why = explainHabitat(habitat, cover, dynamics);
    const lines = [
      why.summary,
      ...why.causes.map(c => `  cause: ${c}`),
      ...why.limits.map(l => `  limit: ${l}`),
      ...why.missing.map(m => `  missing face ${m.face}: ${m.reason}`),
    ];
    return succeeded({ ...why, lines });
  }

  if (action === 'picture') {
    const renderCpu = booleanFlag(ask.flags, 'render');
    const widthPx = Math.max(24, Math.min(320, Math.round(numericFlag(ask.flags, 'width') ?? 96)));
    const heightPx = Math.max(16, Math.min(200, Math.round(numericFlag(ask.flags, 'height') ?? 60)));
    const patch = patchFromHabitat(habitat);
    const lookBed = patch.at(patch.alongForX(0), 0, 0.25).p;
    const look: Vector3 = [lookBed[0], lookBed[1], lookBed[2] + 0.25];
    const eye: Vector3 = [lookBed[0] + 2.0, lookBed[1] - 2.2, lookBed[2] + 1.35];
    const packet = buildReefPicture(
      patch,
      { eye, look, fovDeg: 60, widthPx: 900, farM: 10, knobPx: 6 },
      { blueDiveLamp: habitat.isNight, yellowBarrierFilter: habitat.isNight, maxShapesPerKind: 1, minColonyLevel: 3 },
    );
    const image = renderCpu
      ? renderReefPictureCpu(packet, { eye, look, fovDeg: 60, widthPx, heightPx }, {
          blueDiveLamp: habitat.isNight,
          yellowBarrierFilter: habitat.isNight,
        })
      : undefined;
    const lines = [
      `Picture packet at ${targetAddress} (${cover.community}, ${habitat.depthM.toFixed(1)} m): ${packet.stats.settledCount} colonies, ${packet.stats.totalTriangles} tris, ${packet.stats.volumeCount} volumes, ${packet.stats.pointCount} points, ${packet.stats.lampCount} lamps.`,
      `Shared emission: visible ${packet.emission.visibleWatts.toFixed(3)} W (fluo ${packet.emission.fluorescenceWatts.toFixed(3)} W, bio ${packet.emission.bioluminescenceWatts.toFixed(3)} W, vent ${packet.emission.thermalVentWatts.toFixed(3)} W).`,
    ];
    return succeeded({
      address: targetAddress,
      community: cover.community,
      depthM: habitat.depthM,
      stats: packet.stats,
      emission: {
        visibleWatts: packet.emission.visibleWatts,
        nearIrWatts: packet.emission.nearIrWatts,
        fluorescenceWatts: packet.emission.fluorescenceWatts,
        bioluminescenceWatts: packet.emission.bioluminescenceWatts,
        thermalVentWatts: packet.emission.thermalVentWatts,
        lampCount: packet.emission.lamps.length,
      },
      ...image && { imageMetrics: image.metrics },
      lines,
    });
  }

  if (action !== 'at') {
    return failed({ kind: 'usage', say: `Unknown reef action '${action}'. Use at, why, kinds, proof, or picture.` });
  }

  const warmthC = habitat.warmthK - KELVIN_ZERO_C;
  const glowWm2 = estimateGlowWm2(habitat, cover);
  const lines = [
    `${cover.community} at ${targetAddress}: depth ${habitat.depthM.toFixed(1)} m, ${warmthC.toFixed(1)} °C, salinity ${habitat.salinityGKg.toFixed(1)} g/kg, clarity ${habitat.clearnessM.toFixed(1)} m.`,
    `Cover: coral ${(cover.coralCover * 100).toFixed(1)}%, kelp ${(cover.kelpCover * 100).toFixed(1)}%, seagrass ${(cover.seagrassCover * 100).toFixed(1)}%, vent ${(cover.ventCover * 100).toFixed(1)}%, roughness ${cover.roughnessM.toFixed(2)} m.`,
    `State: ${dynamics.phase} (${dynamics.thermalStressDhw.toFixed(1)} DHW, bleach ${(dynamics.bleachShare * 100).toFixed(0)}%, age ${dynamics.ageYears.toFixed(1)} yr), glow ${glowWm2.toFixed(4)} W/m².`,
    ...habitat.missingFaces.length
      ? [`Missing optional faces: ${habitat.missingFaces.map(m => `${m.face} (${m.reason})`).join(', ')}`]
      : [],
  ];
  return succeeded({
    address: targetAddress,
    community: cover.community,
    depthM: Number(habitat.depthM.toFixed(2)),
    warmthC: Number(warmthC.toFixed(2)),
    salinityGKg: Number(habitat.salinityGKg.toFixed(2)),
    clearnessM: Number(habitat.clearnessM.toFixed(2)),
    lightPct: Number((habitat.lightShare * 100).toFixed(2)),
    flowPct: Number((habitat.flow * 100).toFixed(2)),
    slopePct: Number((habitat.steep * 100).toFixed(2)),
    sandPct: Number((habitat.sandShare * 100).toFixed(2)),
    coralCoverPct: Number((cover.coralCover * 100).toFixed(2)),
    kelpCoverPct: Number((cover.kelpCover * 100).toFixed(2)),
    seagrassCoverPct: Number((cover.seagrassCover * 100).toFixed(2)),
    ventCoverPct: Number((cover.ventCover * 100).toFixed(2)),
    roughnessM: Number(cover.roughnessM.toFixed(3)),
    phase: dynamics.phase,
    thermalStressDhw: Number(dynamics.thermalStressDhw.toFixed(2)),
    bleachPct: Number((dynamics.bleachShare * 100).toFixed(1)),
    ageYears: Number(dynamics.ageYears.toFixed(2)),
    glowWm2: Number(glowWm2.toFixed(5)),
    dominantKinds: cover.dominantKinds,
    missingFaces: habitat.missingFaces,
    lines,
  });
}

export async function reefDoctor(ask: ReefDoctorAsk, take?: Take): Promise<ReefDoctorLine> {
  if (!take || !ask.address) {
    return {
      of: 'reef',
      state: 'healthy',
      says: `Ready (${CORAL_RECORDS.length} corals, ${BENTHIC_RECORDS.length} benthics, kelp, seagrass, vents, drifters). Open a sea world to inspect live habitat.`,
    };
  }
  const res = await readHabitatFromFaces(
    take,
    { address: ask.address as PlaceKey, moment: ask.moment },
    { direction: [1, 0, 0], cellM: 10 },
    ask.seed,
    ask.how,
  );
  if (!res.ok) {
    const isMissing = res.error.kind === 'not-in-yet' || res.error.kind === 'part-not-in-yet';
    return {
      of: 'reef',
      state: isMissing ? 'late' : 'fails',
      says: isMissing
        ? `Waiting on ${res.error.kind === 'not-in-yet' ? res.error.face : res.error.what} (not in yet).`
        : `Could not read sea habitat (${res.error.kind}).`,
      next: 'Visit a submerged ocean world with waters enabled.',
    };
  }
  const cover = coverAtSpot(res.value);
  const missingNote = res.value.missingFaces.length
    ? `; optional faces not in yet: ${res.value.missingFaces.map(m => m.face).join(', ')}`
    : '';
  return {
    of: 'reef',
    state: 'healthy',
    says: `${cover.community} at ${res.value.depthM.toFixed(1)} m (coral ${(cover.coralCover * 100).toFixed(0)}%, kelp ${(cover.kelpCover * 100).toFixed(0)}%, vent ${(cover.ventCover * 100).toFixed(0)}%)${missingNote}.`,
  };
}
