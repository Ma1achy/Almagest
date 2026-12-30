import * as det from '../../../core/math/det';
import { byName, draw } from '../../../core/random/chain';
import { CHEMS, fit, type Chem } from '../alien/biochemistry/chem';
import { ELEMENTS, type Element, type Place } from './place';

export interface Need { readonly of: 'solvent' | 'energy' | 'stuff' | 'time'; readonly met: boolean; readonly why: string }
export type Outcome = 'none' | 'not-begun' | 'failed' | 'small' | 'large';
export interface Tried { readonly chem: string; readonly needs: readonly Need[]; readonly could: boolean }
export interface Verdict {
  readonly name: string;
  readonly outcome: Outcome;
  readonly chem: string | undefined;
  readonly sign: string;
  readonly why: string;
  readonly tried: readonly Tried[];
}

// source: Grant 2004, no life known below a water activity of 0.585
const LEAST_ACTIVITY = 0.585;
// source: Hoehler & Jorgensen 2013, microbes live on very little power; the floor by ground area is PRIOR, some millionth of a watt
const LEAST_FOOD_WM2 = 1e-6;
// source: PRIOR, at least 10 Myr of standing liquid for chemistry to find itself (Earth had life within some hundred Myr of its sea, Dodd and others 2017)
const LEAST_GYR = 0.01;
const BEGINS_PER_GYR = 3;
const LARGE_GYR = 2;
const STUFF_LEAST = 0.01;
const NEEDS: Readonly<Record<string, readonly Element[]>> = { 'water-carbon': ELEMENTS, methane: ['C', 'H', 'N'] };
const NEEDS_USUAL: readonly Element[] = ['C', 'H'];
const MAINTAINED_DAYS = 100;

const energyOf = (chem: Chem, place: Place) => chem.eats.reduce((a, e) => a + (place.site.feeds[e] ?? 0), 0);

function tried(chem: Chem, place: Place): Tried {
  const water = chem.solvent === 'water';
  const physical = fit(chem, { ...place.site, feeds: { light: 1e9, redox: 1e9, heat: 1e9, field: 1e9, charge: 1e9, brine: 1e9 } });
  const solvent: Need = !physical.ok ? { of: 'solvent', met: false, why: physical.why }
    : water && place.activity < LEAST_ACTIVITY ? { of: 'solvent', met: false, why: `the water is too salt or acid, activity ${place.activity.toFixed(3)}` }
    : { of: 'solvent', met: true, why: `${chem.solvent} stands liquid` };
  const food = energyOf(chem, place);
  const energy: Need = food >= LEAST_FOOD_WM2 ? { of: 'energy', met: true, why: `${food.toPrecision(2)} W/m2 of ${chem.eats.join(' or ')}` } : { of: 'energy', met: false, why: `no food: ${food.toPrecision(2)} W/m2 of ${chem.eats.join(' or ')}` };
  const lacking = (NEEDS[chem.id] ?? NEEDS_USUAL).filter(e => (place.stuff[e] ?? 0) < STUFF_LEAST);
  const stuff: Need = lacking.length ? { of: 'stuff', met: false, why: `no ${lacking.join(', ')} to build with` } : { of: 'stuff', met: true, why: 'what it is built of is there' };
  const time: Need = place.liquidGyr < LEAST_GYR ? { of: 'time', met: false, why: `the liquid stood ${(place.liquidGyr * 1000).toPrecision(2)} Myr, too short` }
    : place.stayDays < MAINTAINED_DAYS ? { of: 'time', met: false, why: `nothing stays in the right layer longer than ${place.stayDays.toFixed(0)} days` }
    : { of: 'time', met: true, why: `the liquid stood ${place.liquidGyr.toFixed(2)} Gyr` };
  const needs = [solvent, energy, stuff, time];
  return { chem: chem.id, needs, could: needs.every(n => n.met) };
}

function signOf(place: Place, outcome: Outcome): string {
  if (outcome === 'none' || outcome === 'not-begun') return 'nothing of life';
  const lit = place.lit && place.medium !== 'rock';
  if (outcome === 'failed') {
    if (place.medium === 'rock') return 'filaments and skewed carbon left in mineral veins';
    if (place.medium === 'sea') return 'layered mounds and tars left on a floor that froze or dried';
    return lit ? 'old mat layers turned to stone and a stain of dead pigment' : 'skewed carbon in old ice';
  }
  if (outcome === 'large') return 'living things large enough to see, with mats about them';
  if (place.medium === 'air') return 'a tint in the cloud';
  if (place.medium === 'rock') return 'brown and black stains in the cracks';
  if (place.medium === 'sea') return lit ? 'a scum on the shores' : 'films on the underside of the ice and crusts at the vents';
  return lit && place.site.T < 273 ? 'red and green snow' : lit ? 'mats on wet ground' : 'stains on stone';
}

export function solvePlace(place: Place, seed: number, imagined = false): Verdict {
  const chems = CHEMS.filter(c => imagined || c.id === 'water-carbon'), all = chems.map(c => tried(c, place));
  const could = chems.filter((_, i) => all[i]!.could);
  const best = could.sort((a, b) => energyOf(b, place) - energyOf(a, place))[0];
  const whyNot = () => {
    const nearest = [...all].sort((a, b) => b.needs.filter(n => n.met).length - a.needs.filter(n => n.met).length)[0]!;
    return nearest.needs.filter(n => !n.met).map(n => n.why).join('; ');
  };
  const made = (outcome: Outcome, why: string): Verdict => ({ name: place.name, outcome, chem: outcome === 'none' ? undefined : best?.id, sign: signOf(place, outcome), why, tried: all });
  if (!best) return made('none', whyNot());
  const u = (use: string) => draw(byName(seed, 'land', `${place.name}:${best.id}`), `elsewhere.${use}`);
  const chance = 1 - det.exp(-BEGINS_PER_GYR * place.gradient * place.liquidGyr);
  if (u('begins') >= chance) return made('not-begun', `it could, and ${(100 * chance).toFixed(0)} in a hundred such places would have begun; this one did not`);
  if (!place.liquidNow) return made('failed', `it began, and the ${best.solvent} went`);
  // source: PRIOR, most worlds that hold life hold only small life; large bodies need long time, much food and, on water, oxygen (Catling and others 2005)
  const food = energyOf(best, place), large = place.liquidGyr >= LARGE_GYR && food >= 0.02 * best.quick && (best.id !== 'water-carbon' || (place.site.oxygen ?? 0) >= 0.005);
  return made(large ? 'large' : 'small', `${best.id} could, and began: ${food.toPrecision(2)} W/m2 of food${large ? ', enough and long enough for large bodies' : ', enough for small life alone'}`);
}
