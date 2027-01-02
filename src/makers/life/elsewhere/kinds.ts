import { conductiveIceM } from '../../../core/physics/matter/lid';
import { gravityM3KgS2 } from '../../../core/physics/constants';
import { tidalFluxWm2 } from '../../../core/physics/orbits/tides';
import { byName, draw } from '../../../core/random/chain';
import * as det from '../../../core/math/det';
import { SITES } from '../alien/biochemistry/places';
import type { Element, Place } from './place';

export interface PlaceKind {
  readonly kind: string;
  readonly words: string;
  made(seed: number): Place;
}

type Draw = (use: string, low: number, high: number) => number;
const drawer = (seed: number, kind: string): Draw => (use, low, high) => low + (high - low) * draw(byName(seed, 'land', kind), `elsewhere.${use}`);
const logOf = (u: Draw, use: string, low: number, high: number) => det.pow10(u(use, det.log10(low), det.log10(high)));

const ROCK: Readonly<Record<Element, number>> = { C: 0.3, H: 0.6, N: 0.2, O: 1, P: 0.4, S: 0.6 };
const SEALED: Readonly<Partial<Record<Element, number>>> = { C: 0.3, H: 1, N: 0.1, O: 1 };
const EVERY: Readonly<Record<Element, number>> = { C: 1, H: 1, N: 1, O: 1, P: 0.6, S: 1 };

// source: PRIOR for the heat the rock of a moon or small world gives of itself, W/m2 (the Moon some 0.02, Langseth and others 1976)
const OWN_HEAT = 0.02;
// source: Tarnas and others 2018, radiolysis in wet rock gives hydrogen; some 1e-5 W of food for each m2 of ground over a few km (PRIOR for the share)
const RADIOLYSIS_PER_HEAT = 2e-4;
// source: Vance and others 2016, rock under a sea gives hydrogen and the ice gives oxidants: food some thousandth of the heat (PRIOR)
const SEA_FOOD_PER_HEAT = 1e-3;
// source: density of ice Ih some 920 kg/m3; life in a sea under ice sits under the ice, where the two meet
const ICE_DENSITY = 920;

export function sea(surfaceK: number, heatWm2: number, gravity: number, waterM: number, liquidGyr: number, name: string, stuff = ROCK): Place {
  const iceM = conductiveIceM(surfaceK, heatWm2), open = iceM < waterM, pressureBar = ICE_DENSITY * gravity * Math.min(iceM, waterM) / 1e5;
  return {
    name, medium: 'sea', liquidGyr: open ? liquidGyr : 0, liquidNow: open, activity: 0.98, stayDays: 1e9, gradient: heatWm2 > 0.01 ? 1 : 0.2, lit: false, stuff,
    site: { T: 274, swing: 1, p: Math.max(0.01, pressureBar), has: { water: open ? 1 : 0 }, feeds: { redox: heatWm2 * SEA_FOOD_PER_HEAT, heat: heatWm2 * SEA_FOOD_PER_HEAT }, g: gravity },
    facts: { surfaceK, heatWm2, iceM: Math.min(iceM, waterM), waterM },
  };
}

export const PLACE_KINDS: readonly PlaceKind[] = [
  { kind: 'ice-sea', words: 'a sea under the ice of a cold moon', made: seed => {
    const u = drawer(seed, 'ice-sea');
    return sea(u('surface', 60, 130), logOf(u, 'heat', 0.008, 0.3), u('gravity', 0.5, 1.8), u('water', 2e4, 1.5e5), u('age', 0.2, 4.5), 'ice sea');
  } },
  { kind: 'kneaded-moon', words: 'a moon kneaded by the pull of its giant', made: seed => {
    const u = drawer(seed, 'kneaded-moon'), massKg = logOf(u, 'mass', 1e22, 2e23), radiusM = u('radius', 1.2e6, 2.6e6), waterShare = u('water', 0.02, 0.45), surfaceK = u('surface', 70, 130);
    const heat = OWN_HEAT + tidalFluxWm2({ massKg, radiusM, waterShare, ironShare: 0.2, surfaceWarmthK: surfaceK }, { hostMassKg: logOf(u, 'host', 5e25, 2e27), semiMajorAxisM: logOf(u, 'far', 2e8, 2e9), eccentricity: u('e', 0.001, 0.03) });
    const gravity = gravityM3KgS2 * massKg / (radiusM * radiusM);
    const at = sea(surfaceK, heat, gravity, radiusM * waterShare * 0.33, u('age', 0.5, 4.5), 'sea of a kneaded moon');
    return { ...at, facts: { ...at.facts, waterShare } };
  } },
  { kind: 'deep-rock', words: 'wet rock kilometres down', made: seed => {
    const u = drawer(seed, 'deep-rock'), surfaceK = u('surface', 180, 310), heat = logOf(u, 'heat', 0.02, 0.15), depthM = u('depth', 2000, 8000), gravity = u('gravity', 2, 12);
    // source: Fourier, the warmth climbs by the heat over the conductivity of rock, 3 W/(m K)
    const T = surfaceK + heat / 3 * depthM, pressureBar = 2700 * gravity * depthM / 1e5;
    return {
      name: 'deep rock', medium: 'rock', liquidGyr: u('age', 0.3, 4.5), liquidNow: true, activity: u('brine', 0.5, 1), stayDays: 1e9, gradient: 0.5, lit: false, stuff: ROCK,
      site: { T, swing: 0, p: pressureBar, has: { water: u('wet', 0, 1) < 0.75 ? u('pores', 0.01, 0.1) : 0 }, feeds: { redox: heat * RADIOLYSIS_PER_HEAT, heat: heat * RADIOLYSIS_PER_HEAT }, g: gravity },
      facts: { surfaceK, heatWm2: heat, depthM },
    };
  } },
  { kind: 'cloud-deck', words: 'drops in a deck of cloud', made: seed => {
    const u = drawer(seed, 'cloud-deck'), giant = u('giant', 0, 1) < 0.5, gravity = giant ? u('gravity', 10, 25) : u('gravity', 7, 10);
    return {
      // source: Hallsworth and others 2021, the water activity of the clouds of Venus is some 0.004 and of Jupiter's water clouds 0.98; Sagan & Salpeter 1976, updraughts carry a small thing down to the heat in weeks
      name: giant ? 'water clouds of a giant' : 'acid clouds', medium: 'air', liquidGyr: u('age', 1, 4.5), liquidNow: true, activity: giant ? u('wet', 0.9, 1) : u('wet', 0.001, 0.4),
      stayDays: logOf(u, 'stay', 3, 3000), gradient: 0.2, lit: true, stuff: giant ? { ...EVERY, P: 0.05 } : { ...ROCK, H: 0.05 },
      site: { T: u('warm', 255, 330), swing: 4, p: u('press', 0.3, 7), has: { water: 0.5 }, feeds: { light: u('light', 20, 250) }, g: gravity },
      facts: { giant: giant ? 1 : 0 },
    };
  } },
  { kind: 'methane-lake', words: 'a lake of methane under orange haze', made: seed => {
    const u = drawer(seed, 'methane-lake');
    // source: Titan, 94 K and 1.5 bar, lakes of methane and ethane (Stofan and others 2007); acetylene and hydrogen (McKay & Smith 2005)
    return {
      name: 'methane lake', medium: 'sea', liquidGyr: u('age', 0.5, 4), liquidNow: true, activity: 0.98, stayDays: 1e9, gradient: 0.2, lit: true, stuff: { C: 1, H: 1, N: 0.8, O: 0.02 },
      site: { T: u('warm', 89, 100), swing: 1, p: u('press', 1, 2), has: { methane: 0.6, water: 0 }, feeds: { redox: u('food', 0.01, 0.3), light: u('light', 0.1, 1) }, g: u('gravity', 1, 2) },
      facts: {},
    };
  } },
  { kind: 'high-pressure-ice', words: 'a deep sea that lies between two layers of ice', made: seed => {
    const u = drawer(seed, 'high-pressure-ice'), at = sea(u('surface', 100, 220), logOf(u, 'heat', 0.02, 0.2), u('gravity', 5, 14), u('water', 3e5, 9e5), u('age', 1, 4.5), 'sea over high pressure ice', SEALED as Record<Element, number>);
    // source: Noack and others 2016, on a world of much water high pressure ice shuts the rock off from the sea, so little leaches out of it
    return { ...at, gradient: 0.1 };
  } },
  { kind: 'rogue', words: 'a world with no sun, warmed from inside', made: seed => {
    const u = drawer(seed, 'rogue'), heat = logOf(u, 'heat', 0.005, 0.2);
    return sea(u('surface', 30, 60), heat, u('gravity', 3, 14), logOf(u, 'water', 1e3, 2e5), u('age', 1, 8), 'sea of a world without a sun');
  } },
  { kind: 'comet', words: 'a comet, melted once by short-lived aluminium', made: seed => {
    const u = drawer(seed, 'comet');
    // source: Jewitt and others 2007, 26Al can keep water in a large comet liquid for a few million years, if it melts at all
    return {
      name: 'comet', medium: 'ice', liquidGyr: u('melt', 0, 1) < 0.5 ? u('long', 0.0005, 0.006) : 0, liquidNow: false, activity: 0.95, stayDays: 1e9, gradient: 0.2, lit: false, stuff: EVERY,
      site: { T: 274, swing: 1, p: 1, has: { water: 1 }, feeds: { heat: 1e-3, redox: 1e-4 }, g: 0.01 },
      facts: {},
    };
  } },
  { kind: 'snowfield', words: 'snow and wet ground in thin sunlight', made: seed => {
    const u = drawer(seed, 'snowfield');
    return {
      name: 'snowfield', medium: 'ground', liquidGyr: u('age', 0.5, 4.5), liquidNow: u('now', 0, 1) < 0.8, activity: u('wet', 0.6, 1), stayDays: 1e9, gradient: 1, lit: true, stuff: ROCK,
      site: { T: u('warm', 245, 285), swing: u('swing', 2, 30), p: logOf(u, 'press', 0.008, 2), has: { water: 0.3 }, feeds: { light: u('light', 30, 300), redox: 0.01 }, g: u('gravity', 3, 12) },
      facts: {},
    };
  } },
  { kind: 'written', words: 'a place written down with its own chemistry', made: seed => {
    const names = Object.keys(SITES).sort(), name = names[Math.floor(draw(byName(seed, 'land', 'written'), 'elsewhere.which') * names.length)]!, site = SITES[name]!;
    return { name, medium: 'ground', site, stuff: EVERY, liquidGyr: 3, liquidNow: true, activity: 0.95, stayDays: 1e9, gradient: 0.6, lit: (site.feeds.light ?? 0) > 0, facts: {} };
  } },
];

export const placeKind = (kind: string): PlaceKind | undefined => PLACE_KINDS.find(k => k.kind === kind);
