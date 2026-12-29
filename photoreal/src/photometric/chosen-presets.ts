/**
 * Presets whose values we chose, over the generated ones (generated/config.ts, whose generator is outside this
 * repository). Everything reads PRESETS and SCENARIO_RECIPES from here; writing generated/config.ts anew changes none
 * of the values below. Each value's source is in docs/preset-sources.json.
 *
 * spiral, barred, edge_on and the parallel-tails merger were first named after galaxies held out for another study, and
 * four more scenarios had such a galaxy's catalogue number as seed (docs/provenance.md). Each is now one ordinary member
 * of a population measured in hundreds of galaxies or more. None is a portrait. Seeds have five digits, so none is an
 * NGC or IC number.
 */
import { ELLIPTICAL_BASE, MERGER_BASE, PRESETS as GENERATED, SCENARIO_RECIPES as RECIPES, type CorePresetId } from './generated/config';
import type { ProceduralGalaxyParams } from './types';
export type { CorePresetId } from './generated/config';

type Values = Partial<ProceduralGalaxyParams>;
type ScenarioRecipe = (typeof RECIPES)[number];

/** Settings of the drawing, not of the galaxy: these stay the generated ones. */
export const SETTINGS = ['nStellar', 'nDustEmit', 'nFgStars', 'photometricLit', 'scaffoldOnly', 'unrestricted', 'qualityTier'] as const;

/**
 * What every scene starts from (presets.ts baseGal, procedural.ts defaultParams). These are the values the spiral preset
 * had until f400cb108, held here so that changing that preset moves nothing else. Their origin is not known, except
 * for the three of the bulge; docs/preset-sources.json lists which scene inherits which.
 */
const INHERITED_VALUES = {
  seed: 628, bulge: .13, bulgeSize: .12, bulgeFlat: .78, sersicN: 1.55, thick: .1, halo: .05,
  arms: 2, pitchDeg: 17.5, armStrength: .86, armWidth: .28, flocc: .24,
  bar: .12, barLen: .55, barAngleDeg: 22, ring: 0, ringR: 1.05, nRings: 1,
  dust: .72, knots: .84, intrinsicLum1e6LsunR: 24000,
} satisfies Values;

const spiral = {
  seed: 57521, bulge: .1, bulgeSize: .14, bulgeFlat: .78, sersicN: 1.5, thick: .1, halo: .05,
  arms: 2, pitchDeg: 15.4, armStrength: .91, armWidth: .28, flocc: .2,
  bar: 0, barLen: .55, barAngleDeg: 0, ring: 0, ringR: 1, nRings: 1,
  dust: .72, knots: .92, intrinsicLum1e6LsunR: 19700,
} satisfies Values;
const barred = {
  ...spiral, seed: 61657, bar: .9, barLen: .96, barFraction: .23, barAngleDeg: 24, bpPseudobulge: .7, ring: .5, ringR: 1,
  pitchDeg: 18.3, knots: .84, intrinsicLum1e6LsunR: 22300,
} satisfies Values;
const edgeOn = {
  ...spiral, seed: 35089, bulge: .3, bulgeSize: .2, sersicN: 3.4, thick: .09, halo: .08, bar: .6, barLen: .82, barFraction: .19,
  barAngleDeg: 18, bpPseudobulge: .7, pitchDeg: 12.6, dust: .9, knots: .84, warpStrength: .24, warpAngleDeg: 18,
  intrinsicLum1e6LsunR: 25500,
} satisfies Values;

/** Values of ours, by preset. They are all the physical values of that preset. */
export const CHOSEN: Partial<Record<CorePresetId, Values>> = { spiral, barred, edge_on: edgeOn };

/** Values of ours, by scenario: again all of them. */
export const CHOSEN_SCENARIOS: Record<string, { label: string; preset?: CorePresetId; params: Values }> = {
  spiral: { label: 'Rosse · Grand-design spiral', preset: 'spiral', params: {} },
  barred: { label: 'Rosse · Barred spiral (bar-lane shocks)', preset: 'barred', params: {} },
  edge_on: { label: 'Rosse · Edge-on with dust', preset: 'edge_on', params: {} },
  rosse_hand_drawn_arms: { label: 'Rosse · Hand-drawn arms (three crisp arms)', preset: 'spiral', params: { seed: 27449, arms: 3, pitchDeg: 16.4, vary: .72, knots: .84, intrinsicLum1e6LsunR: 18400 } },
  rosse_stellar_populations: { label: 'Rosse · Stellar populations (golden bulge, sapphire OB, ruby H II)', preset: 'spiral', params: { seed: 73421, bulge: .3, bulgeSize: .2, sersicN: 3.4, pitchDeg: 16.3, intrinsicLum1e6LsunR: 22300 } },
  rosse_layered_ring_ghost: { label: 'Rosse · Layered: ringed galaxy, ghost reflection', preset: 'spiral', params: { seed: 52850, bar: .42, barLen: .82, ring: .76, ringR: .86, pitchDeg: 15.5 } },
  rosse_stellar_streams: { label: 'Rosse · Stellar streams (two tidal streams around an elliptical)', params: { seed: 52711, bulgeFlat: .76, sersicN: 3.8, bulgeSize: .52, streamStrength: 1, streamCount: 2, gcSwarm: .6 } },
  rosse_merger_parallel_tails: {
    label: 'Rosse · Merger: parallel tails (two equal discs, straight tidal tails)', preset: 'spiral',
    params: {
      seed: 84659, dust: .72, knots: 1, intrinsicLum1e6LsunR: 34100,
      mergerMassRatio: .8, mPeri: 1.3, mStage: 2.35, mEcc: 1, mSpin1: 20, mSpin2: 30, mNode1Deg: 0, mNode2Deg: 180, mTilt: 12, mFriction: .35,
    },
  },
};

const settings = (p: Values) => Object.fromEntries(SETTINGS.flatMap(k => k in p ? [[k, p[k]]] : [])) as Values;

/** The start of every scene: the drawing settings and the values above. */
export const INHERITED = { ...settings(GENERATED.spiral), ...INHERITED_VALUES } as ProceduralGalaxyParams;

/** Generated presets with ours whole in their place: of a preset of ours only the drawing settings are still generated. */
export const presetsOver = (generated: typeof GENERATED) => Object.fromEntries(Object.entries(generated).map(([id, p]) => {
  const ours = CHOSEN[id as CorePresetId];
  return [id, ours ? { ...settings(p), ...ours } : p];
})) as typeof GENERATED;

/** The same for the scenarios; camera and observation stay the generated ones. */
export const recipesOver = (recipes: readonly ScenarioRecipe[]): ScenarioRecipe[] => recipes.map(r => {
  const ours = CHOSEN_SCENARIOS[r.id];
  if (!ours) return r;
  const { preset: _, ...rest } = r;
  return { ...rest, label: ours.label, ...(ours.preset ? { preset: ours.preset } : {}), params: { ...settings(r.params), ...ours.params } };
});

export const PRESETS = presetsOver(GENERATED);
export const SCENARIO_RECIPES: readonly ScenarioRecipe[] = recipesOver(RECIPES);

/** By scenario: what it takes from INHERITED because neither its base, its preset nor itself sets it. */
export function inherits(): Record<string, string[]> {
  return Object.fromEntries(SCENARIO_RECIPES.map(r => {
    const own = { ...(r.base === 'elliptical' ? { ...PRESETS.elliptical, ...ELLIPTICAL_BASE } : r.base === 'merger' ? MERGER_BASE : {}), ...(r.preset && PRESETS[r.preset]), ...r.params };
    return [r.id, Object.keys(INHERITED_VALUES).filter(k => !(k in own))];
  }));
}
