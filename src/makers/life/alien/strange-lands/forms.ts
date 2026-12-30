import { Dice } from '../../../../core/random/dice';
import { selfHeightM, selfSpanM } from '../../../../core/physics/dynamics/span';
import { stuffById } from '../../../../core/physics/matter/substances/face';
import { broken } from '../../../../core/result';
import { boil, halfWidth, eclipse, runOff, C2K } from '../habitats/laws';
import { LAWS, limits, type Genome } from '../genomes/genome';
import { fauna } from '../island-ecology/herd';
import { homeOf } from '../island-ecology/sow';
import { height, thickest } from '../island-ecology/islands';
import { grows, lifts, unfit } from '../island-ecology/world';
import type { Rock, StrangeWorld } from './record';

export const FORMS = ['sea-stacks', 'terraces', 'hanging-isles', 'fungus-wood', 'glow', 'buttress-forest', 'herds', 'flyers', 'sky-giant'] as const;
export type FormName = (typeof FORMS)[number];
export interface Grown {
  readonly form: FormName;
  readonly grows: boolean;
  readonly why: readonly string[];
  readonly numbers: Readonly<Record<string, number>>;
}
export const ROCK_STUFF: Readonly<Record<Rock, string>> = { calcite: 'calcite', quartz: 'quartz', forsterite: 'forsterite', gypsum: 'gypsum', ice: 'bubbly ice' };
const ROCK_SAYS: Readonly<Record<Rock, string>> = { calcite: 'limestone', quartz: 'sandstone', forsterite: 'basalt', gypsum: 'gypsum', ice: 'water ice' };

export function strengthOf(rock: Rock): { pullPa: number; pushPa: number; densityKgM3: number } {
  const found = stuffById(ROCK_STUFF[rock]);
  if (!found.ok) return broken(`No substance for the rock ${rock}`);
  const s = found.value;
  return { pullPa: s.strength.pullPa.value, pushPa: s.strength.pushPa.value, densityKgM3: s.density.value };
}

// source: ESTIMATE, sizes of the draws and thresholds at which a habit is met; all are read off the record
const SEA_WET = 0.45, STACK_R_M = [40, 100] as const, STACK_TALL = [1.6, 3.2] as const, ARCH_THICK_M = [6, 25] as const;
const ISLE_CLEAR_M = 30, SPRING_W_M2 = 0.06, POOL_M = [3, 12] as const, TRUNK_M = [0.6, 4] as const;

type Rule = (w: StrangeWorld, d: Dice) => Grown;
const no = (form: FormName, ...why: string[]): Grown => ({ form, grows: false, why, numbers: {} });
const yes = (form: FormName, why: string[], numbers: Record<string, number>): Grown => ({ form, grows: true, why, numbers });
const barren = (w: StrangeWorld): string => !w.imaginedLife ? 'imagined life is off in the recipe' : unfit(w) ?? '';
const light = (w: StrangeWorld): number => w.stars.reduce((a, s) => a + s.flux, 0) / 1361;
const bodyOf = (g: Genome, w: StrangeWorld) => limits(g, homeOf(w));

const RULES: Readonly<Record<FormName, Rule>> = {
  'sea-stacks': (w, d) => {
    if (!w.liquid || w.wet < SEA_WET) return no('sea-stacks', 'no standing sea to cut a coast');
    const rock = strengthOf(w.rock), radiusM = d.between(...STACK_R_M) * Math.min(1.5, 9.81 / w.g);
    const heightM = radiusM * d.between(...STACK_TALL), limitM = selfHeightM(rock.pushPa, rock.densityKgM3, w.g);
    const thickM = d.between(...ARCH_THICK_M), spanM = selfSpanM(rock.pullPa, rock.densityKgM3, w.g, thickM);
    return yes('sea-stacks', [
      `waves of the ${w.solvent} sea cut ${ROCK_SAYS[w.rock]} along its joints and leave towers, notched at the water`,
      `a column of this rock stands to ${Math.round(limitM)} m before its foot is crushed, so these stand`,
      `a roof ${Math.round(thickM)} m thick spans up to ${Math.round(spanM)} m, so a cave cut through leaves an arch`,
      w.rock === 'calcite' ? 'rain takes up carbon dioxide, runs down the faces and leaves limestone streaked' : 'run-off stains the faces in streaks',
    ], { heightM, radiusM, limitM, spanM, thickM, streaks: w.rock === 'calcite' ? 1 : 0.6 });
  },
  terraces: (w, d) => {
    if (!w.liquid || w.solvent !== 'water') return no('terraces', 'no water to carry rock in solution');
    if (w.heatWm2 < SPRING_W_M2) return no('terraces', 'too little heat from below for hot springs');
    if (w.rock === 'ice') return no('terraces', 'no mineral that water can carry and leave behind');
    const sizeM = d.between(...POOL_M), hotC = Math.min(boil(w.p0), w.T + 70 * Math.min(1, w.heatWm2 / 0.2));
    return yes('terraces', [
      `springs at ${Math.round(hotC)} C bring dissolved ${w.rock === 'calcite' ? 'lime' : 'silica'} to the air`,
      'it falls out fastest where the water is thinnest, at each rim, so every pool builds its own dam',
      w.rock === 'calcite' ? 'the dams are travertine' : 'the dams are sinter',
    ], { sizeM, hotC, coolAt40M: runOff(40, hotC, w.T, 0.004), rimM: 0.012 * sizeM });
  },
  'hanging-isles': w => {
    if (!lifts(w)) return no('hanging-isles', 'nothing holds rock in the air by the laws; an optional rule of the recipe, off unless asked for');
    const heightM = height(w, 1);
    if (heightM <= ISLE_CLEAR_M) return no('hanging-isles', 'the lifting ore of this recipe is too weak to raise rock clear of the ground at this gravity');
    return yes('hanging-isles', ['the recipe adds a lifting ore, which no known law gives', 'pieces float where its pull matches their weight and shed their water in falls'],
      { thickestM: thickest(w), heightM });
  },
  'fungus-wood': (w, d) => {
    if (!grows(w)) return no('fungus-wood', barren(w));
    if (w.wet < 0.5 || !(w.locked || light(w) < 0.8)) return no('fungus-wood', 'needs damp ground and dim light, where eaters of dead matter outgrow leaves');
    const trunkM = d.between(...TRUNK_M);
    return yes('fungus-wood', ['in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood', 'a stem this thick holds its cap to the buckling height'],
      { trunkM, tallestM: LAWS.tall(trunkM, w.g / 9.81) });
  },
  glow: w => {
    if (!grows(w)) return no('glow', barren(w));
    if (w.wet < 0.5 || !(w.locked || w.day > 1.5 * 86400 || light(w) < 0.8)) return no('glow', 'long bright days: living light would not be seen and does not pay');
    return yes('glow', ['nights or shade are long, so calling with light pays', 'the damp air scatters it, and the mist over the undergrowth is lit from below'], { mist: w.wet });
  },
  'buttress-forest': (w, d) => {
    if (!grows(w)) return no('buttress-forest', barren(w));
    if (!(w.wet > 0.65 && w.T > 16 && w.T < 35 && w.swing < 12)) return no('buttress-forest', 'tall evergreen forest needs warmth and rain the year round');
    const g = w.g / 9.81, trunkM = d.between(...TRUNK_M);
    return yes('buttress-forest', ['rain washes food from deep soil, so roots spread shallow and trunks brace on flanks', 'lianas climb the standing trunks instead of building their own'],
      { trunkM, tallestM: LAWS.tall(trunkM, g) });
  },
  herds: w => {
    if (!grows(w)) return no('herds', barren(w));
    const g = fauna(w, 'walk', 1)[0];
    if (!g) return no('herds', 'no walking body of this world stands up');
    const made = bodyOf(g, w);
    return yes('herds', ['growth on the ground feeds grazers, and grazers in the open stand together', 'legs as thick as this gravity asks'], { sizeM: made.g.size, massKg: made.mass });
  },
  flyers: w => {
    if (!grows(w)) return no('flyers', barren(w));
    const wing = fauna(w, 'glide', 1)[0], bag = fauna(w, 'drift', 1)[0], g = wing ?? bag;
    if (!g) return no('flyers', 'the air is too thin for any body of this world to fly');
    const made = bodyOf(g, w), air = w.air;
    return yes('flyers', [wing ? 'the air bears a wing at the speed these bodies glide' : 'thick air floats a gas bag', `air ${air.toFixed(2)} times ours`],
      { sizeM: made.g.size, massKg: made.mass, glideMs: LAWS.glide(made.mass, w.g / 9.81, air), drifts: bag ? 1 : 0 });
  },
  'sky-giant': w => {
    const giant = w.giant;
    if (!giant) return no('sky-giant', 'a planet on its own, with no giant to circle');
    const widthDeg = 2 * halfWidth(giant.radiusM, giant.distanceM);
    return yes('sky-giant', ['a moon of a giant keeps one face to it, so the giant never moves in the sky',
      giant.ringOuterM ? 'ice inside the Roche limit cannot gather into a moon and stays as a ring' : 'no ring'],
    { widthDeg, eclipseH: eclipse(giant.radiusM, giant.distanceM, w.day) / 3600, ringWidthDeg: giant.ringOuterM ? 2 * halfWidth(giant.ringOuterM, giant.distanceM) : 0, warmK: w.T + C2K });
  },
};

export const formOf = (w: StrangeWorld, form: FormName): Grown => RULES[form](w, new Dice(w.seed, 0x57aa, FORMS.indexOf(form)));
export const formsOf = (w: StrangeWorld): readonly Grown[] => FORMS.map(f => formOf(w, f));
