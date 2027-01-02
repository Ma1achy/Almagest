import * as det from '../../../../../../core/math/det';
import { atOnce } from '../../../../../../core/workers/steps';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { groupsPlaced, isAccepted, showcaseRegions } from '../../../generator';
import { stellarLight as acceptedLight } from '../../../generator/catalogue';
import { catalogueStars } from '../../../generator/diffuse-stellar';
import { showcaseClusters } from '../../../generator/star-clusters';
import { showcaseGas } from '../../../generator/gas/hii-nebulae';
import { DIG_FRACTION } from '../../../physics/dust/gas/grid/maps';
import { absorbedRate, ionisingSite, nebularFraction } from '../../../physics/gas/light/ionisation';
import { KNOT_LIFE } from '../../../physics/galaxy-model';
import { barPoint } from '../../../physics/stellar/bar';
import { BAR_Q } from '../../../physics/stellar/bar.twin';
import { emissionBudget } from '../../../presets/procedural/budget';
import { stellarLight } from '../../../scene/stellar/populations';
import { NEBULA_LOG_AGE } from '../../../spectrum/emission/nebular';
import { barHookDeriv, smoothstep01, type GalaxyStructureContext } from '../../galaxy-field';
import { starClusterSteps, type ObRootDonor } from '../star-clusters';
import { stellarPlan } from './allocation';
import { discStars } from './disc';

export interface PopulationLight { readonly population: number; readonly lum1e6LsunR: number; readonly logAge: number; readonly logZ: number; readonly embedded?: true }

const BAR_IDS = 200000, BAR_ROWS = 640, STARS = 8400;
const OLDEST_MYR = 12;
const KNOT_LOG_AGE = det.log10(KNOT_LIFE) + 6;

// source: e0d9805e3 generator/accepted/diffuse-stellar.ts and subsystems/diffuse-stellar.ts, the ages of the bar's stars and how they crowd at its ends
function barStars(plan: ReturnType<typeof stellarPlan>, lum1e6LsunR: number): PopulationLight[] {
  const { ctx, p, seed, mix, mixing, barVal, light, catalogue } = plan;
  if (!(lum1e6LsunR > 0)) return [];
  const ansae = mix(.97, .68) * barVal * (.5 + .5 * light.bulgeFraction);
  const imbalance = mixing * .16 * det.sin(ctx.arms[0]!.beat) * smoothstep01(0, .45, p.vary ?? .42);
  const shifts = [0, 1, 2, 3].map(j => randF32(seed, STREAM_PHOTO_STELLAR, BAR_IDS, j)), alpha = 1 / (catalogue ? 1.2207440846057596 : 1.1673039782614187);
  const axisRatio = Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q)), rows: PopulationLight[] = [];
  let whole = 0;
  for (let i = 0; i < BAR_ROWS; i++) {
    const id = BAR_IDS + i, mode = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);
    if (mode < .09) continue;
    const drawn = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
    const along = (shifts[0]! + i * alpha) % 1, u = catalogue ? 2 * along - 1 : barPoint(along, (shifts[3]! + i * det.whole(alpha, 4)) % 1, axisRatio)[0], au = Math.abs(u);
    const line = catalogue ? det.hypot(1, barHookDeriv(au)) * (1 - mix(.48, .55) * det.whole(au, 6)) : 1;
    const weight = (line + ansae * det.exp(-(det.whole(((au - .90) / .075), 2)))) * (1 + imbalance * u * smoothstep01(.62, .90, au));
    const logAge = mode > .95 ? 9.1 + .4 * drawn : 9.9 - .21 * au + .28 * (drawn - .5);
    whole += weight;
    rows.push({ population: 2, lum1e6LsunR: weight, logAge, logZ: -.1 });
  }
  return rows.map(row => ({ ...row, lum1e6LsunR: lum1e6LsunR * row.lum1e6LsunR / whole }));
}

interface Births { readonly clusters: NonNullable<GalaxyStructureContext['clusters']>; readonly donors: readonly ObRootDonor[] }

function* birthSteps(ctx: GalaxyStructureContext, ob: number, unplaced: boolean): Generator<void, Births | undefined> {
  const p = ctx.params, { nObMax, sfActivity, exactBudgetMode } = emissionBudget(p, {});
  if (!(ob > 0) || !nObMax) return undefined;
  const own = { ...ctx, anchors: [], clusters: [] }, donors: ObRootDonor[] = [];
  yield* starClusterSteps(own, { nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0, nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0, nObMax, obLum1e6LsunR: ob, sfActivity, exactBudgetMode },
    { sceneRevision: 'mixture', records: donors, unplaced }, showcaseRegions(p) ? showcaseClusters : undefined);
  return { clusters: own.clusters, donors };
}

function youngStars(ctx: GalaxyStructureContext, { clusters }: Births): PopulationLight[] {
  const p = ctx.params, placed = groupsPlaced(p) && !!ctx.gas;
  return clusters.flatMap(({ lum1e6LsunR, logAgeYr: logAge, logZSolar: logZ, center }) => {
    if (placed || !isAccepted(p)) return [{ population: logAge < KNOT_LOG_AGE ? 5 : 7, lum1e6LsunR, logAge, logZ }];
    const inner = 1 - smoothstep01(.33, .73, det.hypot(center[0], center[1]));
    return [{ population: 5, lum1e6LsunR: lum1e6LsunR * (1 - inner), logAge, logZ }, { population: 7, lum1e6LsunR: lum1e6LsunR * inner, logAge, logZ }];
  });
}

// source: e0d9805e3 generator/accepted/hii-nebulae.ts and subsystems/ionised.ts, the light of the gas that the photons escaping from the regions ionise
function ionisedLight(ctx: GalaxyStructureContext, light1e6LsunR: number, { donors }: Births): number {
  const { gas } = ctx, showcase = showcaseRegions(ctx.params), { sfActivity } = emissionBudget(ctx.params, {});
  if (!gas?.tables?.mH2 || !(light1e6LsunR > 0)) return 0;
  const sites = donors.filter(({ logAgeYr }) => logAgeYr < 6 + det.log10(OLDEST_MYR)).map(donor => {
    const site = ionisingSite(gas, donor, showcase ? showcaseGas.locate : undefined);
    return { ...site, weight: site.weight * (1 - smoothstep01(9, OLDEST_MYR, site.ageMyr)) };
  }), photons = sites.reduce((sum, { weight }) => sum + weight, 0), rate = absorbedRate(gas, showcase ? sfActivity : smoothstep01(0, .05, sfActivity));
  if (!(photons > 0)) return 0;
  return DIG_FRACTION * sites.reduce((sum, { weight, ageMyr, logZ }) => {
    const share = weight / photons, logAge = 6 + det.log10(1 + 2 * det.tanh((ageMyr - 1) / 2));
    return sum + light1e6LsunR * share * nebularFraction(rate * share, light1e6LsunR * share, logAge, logZ);
  }, 0);
}

// source: e0d9805e3 stellar-spectra.wgsl population_aged, the eight groups of stars of one galaxy with the ages and metals they hold
export interface PopulationLights { readonly stars: readonly PopulationLight[]; readonly ionised1e6LsunR: number }
export const populationLight = (ctx: GalaxyStructureContext, unplaced = false): PopulationLights => atOnce(populationLightSteps(ctx, unplaced));
export function* populationLightSteps(ctx: GalaxyStructureContext, unplaced = false): Generator<void, PopulationLights> {
  const p = ctx.params, accepted = isAccepted(p), light = accepted ? acceptedLight(p, ctx) : stellarLight(p, ctx), all = p.intrinsicLum1e6LsunR;
  const plan = stellarPlan(ctx, STARS, all * light.diffuse, false, light, accepted ? catalogueStars : undefined), smooth = all * light.diffuse;
  const bar = barStars(plan, smooth * plan.wBar), barML = bar.reduce((sum, row) => sum + row.lum1e6LsunR * plan.stellarML(row.logAge, row.logZ), 0) / Math.max(smooth, 1e-12);
  yield;
  const births = yield* birthSteps(ctx, all * light.ob, unplaced), disc = discStars(plan, barML), out: PopulationLight[] = [
    { population: 0, lum1e6LsunR: smooth * plan.wBulge, logAge: 10, logZ: 0 }, { population: 1, lum1e6LsunR: smooth * plan.wHalo, logAge: 10, logZ: 0 },
    ...bar, ...births ? youngStars(ctx, births) : [], { population: 5, lum1e6LsunR: births ? all * light.hii : 0, logAge: NEBULA_LOG_AGE, logZ: 0, ...!accepted && { embedded: true } },
  ];
  yield;
  disc?.lum1e6LsunR.forEach((lum1e6LsunR, i) => {
    const logAge = disc.logAge[i]!, logZ = disc.logZ[i]!, row = (population: number, share = 1) => { out.push({ population, lum1e6LsunR: lum1e6LsunR * share, logAge, logZ }); };
    if (disc.thick[i]) row(4);
    else if (accepted) {
      const inner = 1 - smoothstep01(.33, .73, disc.radius[i]!);
      row(3, 1 - inner);
      if (inner > 0) row(6, inner);
    } else row(disc.recent[i] === 2 ? logAge < KNOT_LOG_AGE ? 5 : 7 : logAge < 9.002 ? 6 : 3);
  });
  return { stars: out, ionised1e6LsunR: births ? ionisedLight(ctx, all * light.hii, births) : 0 };
}
