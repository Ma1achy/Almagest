import * as det from '../../../core/math/det';
import { gravity, ownSeed, type Body, type StarSystem, EARTH_KG } from '../../../universe/systems/record';
import { sea } from './kinds';
import type { Place } from './place';
import { solvePlace, type Verdict } from './solver';

// source: PRIOR for the heat a rocky body keeps of its own, W/m2, by its mass over the Earth's (Earth 0.09, Davies & Davies 2010)
const heatOf = (body: Body) => (body.tide ?? 0) + 0.09 * det.pow(Math.max(1e-6, body.mass / EARTH_KG), 0.45);

export function placesOfBody(system: StarSystem, body: Body): Place[] {
  if (body.kind === 'star') return [];
  const g = gravity(body), age = system.spec.age, heat = heatOf(body), surfaceK = body.warmth, out: Place[] = [];
  const pressBar = body.air / 1e5;
  const base = { stayDays: 1e9, activity: 0.95, liquidGyr: age, liquidNow: true };
  if (body.make === 'giant' || body.make === 'neptune' || body.make === 'cloud') {
    out.push({ ...base, name: 'cloud decks', medium: 'air', gradient: 0.2, lit: true, stayDays: 30, activity: 0.98, stuff: { C: 1, H: 1, N: 0.5, O: 0.3, P: 0.05, S: 0.3 }, site: { T: 290, swing: 4, p: 5, has: { water: 0.5 }, feeds: { light: 20 }, g }, facts: {} });
    return out;
  }
  if (body.kind === 'comet') return [{ ...base, name: 'comet', medium: 'ice', liquidGyr: 0.003, liquidNow: false, gradient: 0.2, lit: false, stuff: { C: 1, H: 1, N: 1, O: 1, P: 0.5, S: 1 }, site: { T: 274, swing: 1, p: 1, has: { water: 1 }, feeds: { heat: 1e-3 }, g }, facts: {} }];
  if (body.make === 'ice' || body.make === 'sea' && surfaceK < 250) out.push(sea(surfaceK, heat, g, 1e5, age, 'sea under the ice'));
  if (body.make === 'sea' && surfaceK >= 250) out.push({ ...base, name: 'open sea and shore', medium: 'ground', gradient: 1, lit: true, stuff: { C: 1, H: 1, N: 1, O: 1, P: 0.6, S: 1 }, site: { T: surfaceK, swing: 8, p: pressBar, has: { water: 0.7 }, feeds: { light: 200, redox: 0.01 }, g }, facts: {} });
  if (surfaceK >= 80 && surfaceK <= 105 && pressBar > 0.5) out.push({ ...base, name: 'methane lakes', medium: 'sea', gradient: 0.2, lit: true, stuff: { C: 1, H: 1, N: 0.8 }, site: { T: surfaceK, swing: 1, p: pressBar, has: { methane: 0.5, water: 0 }, feeds: { redox: 0.06, light: 0.3 }, g }, facts: {} });
  if (body.make === 'rock' || body.make === 'sea' || body.make === 'soot') {
    const depthM = 3000, T = surfaceK + heat / 3 * depthM;
    out.push({ ...base, name: 'deep rock', medium: 'rock', gradient: 0.5, lit: false, stuff: { C: 0.3, H: 0.6, N: 0.2, O: 1, P: 0.4, S: 0.6 }, site: { T, swing: 0, p: 2700 * g * depthM / 1e5, has: { water: body.make === 'soot' ? 0 : 0.03 }, feeds: { redox: heat * 2e-4 }, g }, facts: { depthM } });
  }
  return out;
}

export interface OfBody { readonly body: string; readonly places: readonly Verdict[] }

export const systemElsewhere = (system: StarSystem, imagined = false): OfBody[] =>
  system.bodies.filter(b => b.kind !== 'star').map(b => ({ body: b.id, places: placesOfBody(system, b).map(p => solvePlace(p, ownSeed(system, b), imagined)) }));
