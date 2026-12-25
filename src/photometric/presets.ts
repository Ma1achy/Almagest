import { SCENARIO_RECIPES, SCENARIO_ALIASES, LEGACY_SCENARIO_NAMES, ELLIPTICAL_BASE, MERGER_BASE, OBS_BASE } from './generated/config';
import {
  fromVotesPhotometricFull,
  GZ2_PEAK_VOTE_ARCHETYPES,
} from './from-votes-photometric';
import { PRESETS as CORE_PRESETS, type CorePresetId } from './procedural';
import { realGalaxyScenarios } from './real-galaxies';
import { tierBudgets } from './subsystems/galaxy-field';
import type { ObsState, ProceduralGalaxyParams, QualityTierId } from './types';
import type { CameraState } from '../core/camera';
import { lightFor, stellarBudget } from './physics/galaxy-model';
import { isAccepted, type Generator } from './generator';
import { acceptedLightPerMass } from './generator/accepted/budget';
import { ACCEPTED_MILKY_WAY } from './generator/accepted/milky-way';
import {
  MILKY_WAY, MILKY_WAY_FREE, MILKY_WAY_OBS, MILKY_WAY_OUTSIDE, MILKY_WAY_SCENARIO_ID, MILKY_WAY_STRUCTURE, sunPose,
} from './milky-way';

export type ScenarioFamilyId =
  | 'galaxies'
  | 'mergers'
  | 'lenses'
  | 'layered'
  | 'stars_artefacts'
  | 'creative'
  | 'tng50_benchmarks'
  | 'gz2_archetypes';

export interface GalaxyScenarioSpec {
  id: string;
  /** The name of the scenario in Ma1achy/Rosse, for the 45 that come from there, or its TNG50/GZ2 title. */
  originName?: string;
  family: ScenarioFamilyId;
  label: string;
  params: ProceduralGalaxyParams;
  camera: {
    inclDeg: number;
    azDeg: number;
    paDeg: number;
    zoom: number;
    /** An observer inside the scene. The orbit angles above stay the outside view. */
    pose?: Partial<CameraState>;
  };
  obsPatch?: Partial<ObsState>;
}

const DEF_TIER: QualityTierId = CORE_PRESETS.spiral.qualityTier ?? 'desktop_96k';
const DEF_BUDGET = tierBudgets(DEF_TIER);

function baseGal(overrides: Partial<ProceduralGalaxyParams> = {}): ProceduralGalaxyParams {
  return {
    ...structuredClone(CORE_PRESETS.spiral),
    stellarMixing: 1,
    qualityTier: DEF_TIER,
    nStellar: DEF_BUDGET.nStellarMacro,
    nDustEmit:
      overrides.dust !== undefined && overrides.dust <= 0.01
        ? 0
        : (overrides.nDustEmit ?? DEF_BUDGET.nDustMacro),
    ...overrides,
  };
}

function baseEllip(overrides: Partial<ProceduralGalaxyParams> = {}): ProceduralGalaxyParams {
  return baseGal({
    ...structuredClone(CORE_PRESETS.elliptical),
    ...ELLIPTICAL_BASE,
    ...overrides,
  });
}

function baseMerger(overrides: Partial<ProceduralGalaxyParams> = {}): ProceduralGalaxyParams {
  return baseGal({
    ...MERGER_BASE,
    ...overrides,
  });
}

function cleanObsPatch(overrides: Partial<ObsState> = {}): Partial<ObsState> {
  return {
    ...OBS_BASE,
    ...overrides,
  };
}

/** A preset's light is that of the galaxy its look was accepted with. Its mass stays; the light of the stars it forms now comes on top (galaxy-model.ts acceptedLight). */
const withItsYoung = (p: ProceduralGalaxyParams): ProceduralGalaxyParams =>
  isAccepted(p) && !p.ages && p.intrinsicLum1e6LsunR > 0 ? { ...p, intrinsicLum1e6LsunR: lightFor(p, 1e6 * p.intrinsicLum1e6LsunR / acceptedLightPerMass(p)) / 1e6 } : p;

const bases = { galaxy: baseGal, elliptical: baseEllip, merger: baseMerger };
const BUILTIN_SCENARIOS: readonly GalaxyScenarioSpec[] = SCENARIO_RECIPES.map(
  ({ base, preset, params, obsPatch, camera, ...scenario }) => ({
    ...scenario,
    params: withItsYoung(bases[base]({ ...(preset && structuredClone(CORE_PRESETS[preset])), ...params })),
    camera,
    obsPatch: cleanObsPatch(obsPatch),
  }),
);

// Build the 10 Peak-Vote GZ2 Atlas Archetypes directly via the 30-column raw vote mapper
const GZ2_SCENARIOS: readonly GalaxyScenarioSpec[] = GZ2_PEAK_VOTE_ARCHETYPES.map((rec) => {
  const mapped = fromVotesPhotometricFull(rec.votesRaw, rec.seed, 24000, rec.extras, DEF_TIER);
  return {
    id: rec.id,
    family: 'gz2_archetypes',
    label: rec.label,
    params: withItsYoung(mapped.params),
    camera: mapped.cameraPatch,
    obsPatch: cleanObsPatch(mapped.obsPatch),
  };
});

/** Literature parameters with citations live in milky-way.ts. Solve the r-band
 * luminosity that gives the literature stellar mass through the engine's own
 * mass-to-light (physics/galaxy-model.ts). */
function milkyWayParams(): ProceduralGalaxyParams {
  const p = baseGal({ ...MILKY_WAY_STRUCTURE, ...MILKY_WAY_FREE, ...ACCEPTED_MILKY_WAY });
  p.intrinsicLum1e6LsunR = lightFor(p, MILKY_WAY.stellarMassMsun) / 1e6;
  return p;
}

/** The same galaxy under other laws: its stellar mass stays, its light follows from it, and the Milky Way takes the record those laws were held to. */
export function withGenerator(p: ProceduralGalaxyParams, generator: Generator): ProceduralGalaxyParams {
  const to = { ...p, generator }, record = generator === 'measured' ? MILKY_WAY_STRUCTURE : ACCEPTED_MILKY_WAY;
  if ((p.molecularRing ?? 0) > 0) for (const k of Object.keys(ACCEPTED_MILKY_WAY) as (keyof ProceduralGalaxyParams)[]) Object.assign(to, { [k]: record[k] });
  return { ...to, intrinsicLum1e6LsunR: lightFor(to, stellarBudget(p).stellarMass) / 1e6 };
}

const MILKY_WAY_SCENARIO: GalaxyScenarioSpec = {
  id: MILKY_WAY_SCENARIO_ID,
  family: 'galaxies',
  label: 'Milky Way · from the Sun',
  params: milkyWayParams(),
  camera: { ...MILKY_WAY_OUTSIDE, pose: sunPose(0, 0) },
  obsPatch: cleanObsPatch(MILKY_WAY_OBS),
};

export const ALL_SCENARIOS: readonly GalaxyScenarioSpec[] = [
  ...BUILTIN_SCENARIOS,
  MILKY_WAY_SCENARIO,
  ...realGalaxyScenarios(baseGal, cleanObsPatch),
  ...GZ2_SCENARIOS,
];

export const SCENARIO_BY_ID: ReadonlyMap<string, GalaxyScenarioSpec> = new Map(
  ALL_SCENARIOS.map((s) => [s.id, s]),
);

export const ORIGIN_SCENARIOS: readonly GalaxyScenarioSpec[] = ALL_SCENARIOS.filter(
  (s) => s.originName !== undefined,
);

export function findScenario(idOrName: string | CorePresetId): GalaxyScenarioSpec {
  const byId = SCENARIO_BY_ID.get(idOrName);
  if (byId) return byId;
  const byName = ALL_SCENARIOS.find((s) => s.originName === idOrName);
  if (byName) return byName;
  const norm = idOrName.trim().toLowerCase();
  const aliasId = SCENARIO_ALIASES[norm];
  if (aliasId) {
    const byAlias = SCENARIO_BY_ID.get(aliasId);
    if (byAlias) return byAlias;
  }
  const byCaseInsensitive = ALL_SCENARIOS.find(
    (s) =>
      s.id.toLowerCase() === norm ||
      s.originName?.toLowerCase() === norm ||
      s.originName?.toLowerCase().startsWith(norm) ||
      LEGACY_SCENARIO_NAMES[s.id]?.startsWith(norm),
  );
  if (byCaseInsensitive) return byCaseInsensitive;
  return ALL_SCENARIOS[0]!;
}
