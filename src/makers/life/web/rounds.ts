import type { PlaceWeb } from '../biospheres/web';

export type Element = 'C' | 'N' | 'P';
export type Store = 'air' | 'living' | 'dead' | 'soil' | 'sea' | 'rock';
export interface Flow { readonly element: Element; readonly from: Store; readonly to: Store; readonly gM2Yr: number; readonly why: string }
export interface Rounds { readonly flows: readonly Flow[]; readonly limit: { readonly element: Element; readonly share: number; readonly why: string } | undefined }

// source: Filippelli 2002, rock gives some 1.7 Tg of phosphorus a year to the land before people, over 1.5e14 m2
const WEATHERED_P = 0.011;
// source: Gruber & Galloway 2008, lightning fixes some 5 Tg of nitrogen a year over the whole Earth of 5.1e14 m2
const LIGHTNING_N = 0.01;
// source: PRIOR, of what is left lying a share washes to the sea and the rest returns where it fell
const WASHED = 0.2;

export function roundsOf(web: PlaceWeb): Rounds {
  const { fixed, given, buried, left } = web.matter, face = web.place.dry ?? web.place.fresh ?? web.place.wet;
  const flows: Flow[] = [];
  const add = (element: Element, from: Store, to: Store, gM2Yr: number, why: string) => { if (gM2Yr > 0) flows.push({ element, from, to, gM2Yr, why }); };
  const ground: Store = web.place.dry ? 'soil' : 'sea';

  for (const e of ['C', 'N', 'P'] as const) {
    const from: Store = e === 'C' ? 'air' : ground;
    add(e, from, 'living', fixed[e], e === 'C' ? 'plants take gas from the air' : 'plants take it up with water');
    add(e, 'living', e === 'C' ? 'air' : ground, given[e], e === 'C' ? 'breathed out' : 'let go as dung and urine');
    add(e, 'living', 'dead', buried[e] + left[e], 'what is not eaten or broken down falls');
    add(e, 'dead', 'rock', buried[e], 'laid down under water or peat');
    add(e, 'dead', e === 'C' ? 'air' : ground, left[e] * (1 - WASHED), 'burns or rots where it lies');
    add(e, 'dead', 'sea', left[e] * WASHED, 'washed down the rivers');
  }

  const washed = (e: Element) => left[e] * WASHED;
  add('C', 'rock', 'air', buried.C, 'volcanoes and weathering return what was buried (Berner 2004)');
  add('C', 'sea', 'air', washed('C'), 'the sea breathes out what the rivers brought');
  const fixedN = buried.N + washed('N');
  add('N', 'air', ground, fixedN, `fixed from the air by lightning (at most ${LIGHTNING_N} g/m2 a year) and by microbes`);
  add('N', 'rock', 'air', buried.N, 'volcanoes and weathering return what was buried');
  add('N', 'sea', 'air', washed('N'), 'microbes without air give it back as gas');
  const needP = buried.P + washed('P'), warmth = face ? Math.max(0, Math.min(2, (face.meanWarmthC + 10) / 25)) : 0;
  const rain = face && face.depthM === 0 ? Math.min(2, face.rainMmYr / 800) : 1, supply = WEATHERED_P * warmth * rain;
  add('P', 'rock', ground, needP, 'weathered out of rock');
  add('P', 'sea', 'rock', washed('P'), 'sinks into the sea floor with the dead');
  return {
    flows,
    limit: needP > supply * 1.0000001 && needP > 0 ? { element: 'P', share: supply / needP, why: `rock gives ${supply.toPrecision(2)} g of phosphorus a square metre a year and the round loses ${needP.toPrecision(2)}` } : undefined,
  };
}

export function balances(rounds: Rounds): Record<Element, Record<Store, number>> {
  const of = (): Record<Store, number> => ({ air: 0, living: 0, dead: 0, soil: 0, sea: 0, rock: 0 });
  const out = { C: of(), N: of(), P: of() };
  for (const f of rounds.flows) { out[f.element][f.from] -= f.gM2Yr; out[f.element][f.to] += f.gM2Yr; }
  return out;
}
