import type { AbilityId } from '../settlements/development/abilities';

export interface Parcel { readonly good: string; readonly kg: number }
export interface Making {
  readonly id: string;
  readonly takes: readonly Parcel[];
  readonly gives: readonly Parcel[];
  readonly wastes: readonly { readonly what: string; readonly kg: number }[];
  readonly draws: { readonly waterKg: number; readonly airKg: number };
  readonly workHours: number;
  readonly heatJ: number;
  readonly powerJ: number;
  readonly heatK: number;
  readonly tools: readonly Parcel[];
  readonly learnYears: number;
  readonly hours: number;
  readonly needs: readonly AbilityId[];
  readonly place: 'field' | 'water' | 'workshop' | 'mill' | 'works' | 'orbit';
}

type Lines = readonly (readonly [string, number])[];
const parcels = (lines: Lines): Parcel[] => lines.map(([good, kg]) => ({ good, kg }));
interface Written {
  readonly takes?: Lines; readonly gives: Lines; readonly wastes?: Lines; readonly water?: number; readonly air?: number; readonly work: number;
  readonly heat?: number; readonly power?: number; readonly heatK?: number; readonly tools?: Lines; readonly learn?: number; readonly hours?: number;
  readonly needs?: readonly AbilityId[]; readonly place?: Making['place'];
}
const making = (id: string, w: Written): Making => ({ id, takes: parcels(w.takes ?? []), gives: parcels(w.gives), wastes: (w.wastes ?? []).map(([what, kg]) => ({ what, kg })),
  draws: { waterKg: w.water ?? 0, airKg: w.air ?? 0 }, workHours: w.work, heatJ: (w.heat ?? 0) * 1e6, powerJ: (w.power ?? 0) * 1e6, heatK: w.heatK ?? 300,
  tools: parcels(w.tools ?? []), learnYears: w.learn ?? 0.1, hours: w.hours ?? w.work, needs: w.needs ?? [], place: w.place ?? 'workshop' });

// source: OURS, batch figures of the order of hand-craft and works records (Smil 2017, Energy and Civilization, for field, mill and smelting hours and heat); masses close in each
export const MAKINGS: readonly Making[] = [
  // source: Smil 2017, Energy and Civilization: an hour of work or more to a kilogram of grain by hand, some minutes by engine
  making('grow grain', { gives: [['grain', 100]], wastes: [['straw and husk', 150], ['spent water', 100000]], water: 100200, air: 50, work: 200, needs: ['farming'], place: 'field', hours: 2000, learn: 2 }),
  making('plough grain with beasts', { gives: [['grain', 100]], wastes: [['straw and husk', 150], ['spent water', 100000]], water: 100200, air: 50, work: 90, needs: ['herding'], place: 'field', hours: 2000, learn: 2 }),
  making('farm grain by steam', { gives: [['grain', 100]], wastes: [['straw and husk', 150], ['spent water', 100000]], water: 100200, air: 50, work: 20, power: 30, needs: ['steam'], place: 'field', hours: 2000, learn: 2 }),
  making('farm grain by current', { gives: [['grain', 100]], wastes: [['straw and husk', 150], ['spent water', 100000]], water: 100200, air: 50, work: 3, power: 60, needs: ['electric'], place: 'field', hours: 2000, learn: 2 }),
  making('grow greens', { gives: [['greens', 100]], wastes: [['trimmings', 20], ['spent water', 20000]], water: 20100, air: 20, work: 40, needs: ['farming'], place: 'field', hours: 1500, learn: 1 }),
  making('gather wild food', { gives: [['greens', 10]], wastes: [['peel', 1]], water: 0, air: 11, work: 8, place: 'field', learn: 3 }),
  making('grow under water', { gives: [['greens', 100]], wastes: [['fronds', 20]], water: 100, air: 20, work: 30, needs: ['farming'], place: 'water', hours: 1500, learn: 2 }),
  making('fish', { gives: [['fish', 20]], wastes: [['offal', 4]], water: 24, work: 10, place: 'water', learn: 2 }),
  making('hunt', { gives: [['meat', 20], ['hide', 4]], wastes: [['bone and gut', 10]], water: 34, work: 20, place: 'field', learn: 4 }),
  making('tend beasts', { takes: [['greens', 200]], gives: [['meat', 20], ['hide', 4]], wastes: [['dung and breath', 176]], work: 10, needs: ['herding'], place: 'field', learn: 2 }),
  making('cut wood', { gives: [['wood', 200]], wastes: [['bark', 20]], water: 0, air: 220, work: 5, place: 'field' }),
  making('dig clay', { gives: [['clay', 500]], wastes: [['overburden', 50]], water: 550, work: 8, place: 'field' }),
  making('quarry', { gives: [['stone', 400]], wastes: [['rubble', 100]], water: 500, work: 20, needs: ['masonry'], place: 'field' }),
  making('dig salt', { gives: [['salt', 100]], wastes: [['bittern', 50]], water: 150, work: 12, place: 'field' }),
  making('gather shell', { gives: [['shell', 50]], wastes: [['flesh', 10]], water: 60, work: 6, place: 'water' }),
  making('dry fish', { takes: [['fish', 10], ['salt', 1]], gives: [['dried fish', 4]], wastes: [['vapour and brine', 7]], work: 2, hours: 72 }),
  making('mill grain', { takes: [['grain', 100]], gives: [['flour', 75]], wastes: [['bran', 25]], work: 8, needs: ['farming'] }),
  making('mill by water or beast', { takes: [['grain', 100]], gives: [['flour', 75]], wastes: [['bran', 25]], work: 1, power: 7, needs: ['milling'], place: 'mill' }),
  making('bake', { takes: [['flour', 30], ['wood', 8]], gives: [['bread', 42]], wastes: [['ash and vapour', 8]], water: 12, work: 4, heat: 60, heatK: 500, needs: ['fire'] }),
  making('skin and tan', { takes: [['hide', 8]], gives: [['leather', 3]], wastes: [['scrapings and liquor', 25]], water: 20, work: 12, learn: 3, hours: 700, needs: [] }),
  making('retting', { takes: [['greens', 30]], gives: [['fibre', 4]], wastes: [['pulp', 26]], water: 0, work: 6, needs: ['weaving'] }),
  making('weave', { takes: [['fibre', 1.3]], gives: [['cloth', 1.2]], wastes: [['ends', 0.1]], work: 14, tools: [['tools', 0.001]], learn: 2, needs: ['weaving'] }),
  making('weave on the sea bed', { takes: [['sea fibre', 1.3]], gives: [['sea cloth', 1.2]], wastes: [['ends', 0.1]], work: 18, learn: 3, needs: ['weaving'], place: 'water' }),
  making('gather sea fibre', { gives: [['sea fibre', 10]], wastes: [['fronds', 3]], water: 13, work: 8, place: 'water', needs: ['farming'] }),
  making('char wood', { takes: [['wood', 100]], gives: [['charcoal', 20]], wastes: [['smoke and vapour', 80]], work: 10, hours: 120, needs: ['fire'] }),
  making('dig coal', { gives: [['coal', 1000]], wastes: [['spoil', 300]], water: 1300, work: 15, needs: ['steam'], place: 'works' }),
  making('make coke', { takes: [['coal', 100]], gives: [['coke', 65]], wastes: [['gas and tar', 35]], work: 2, needs: ['metal'], place: 'works', hours: 48 }),
  making('fire pots', { takes: [['clay', 12], ['wood', 15]], gives: [['pots', 10]], wastes: [['vapour and ash', 17]], work: 10, heat: 60, heatK: 1200, air: 0, learn: 3, hours: 30, needs: ['pottery'] }),
  making('shape shell', { takes: [['shell', 12]], gives: [['pots', 9]], wastes: [['chips', 3]], work: 30, learn: 4, needs: ['pottery'], place: 'water' }),
  making('dig ore', { gives: [['iron ore', 1000]], wastes: [['overburden', 2000]], water: 3000, work: 60, needs: ['metal'], place: 'works' }),
  making('smelt iron', { takes: [['iron ore', 200], ['charcoal', 90]], gives: [['iron', 100]], wastes: [['slag', 90], ['furnace gas', 250]], air: 150, work: 30, heat: 1500, heatK: 1600, learn: 7, hours: 12, needs: ['metal', 'fire'], place: 'works' }),
  making('smelt with coke', { takes: [['iron ore', 180], ['coke', 60]], gives: [['iron', 100]], wastes: [['slag', 40], ['furnace gas', 190]], air: 90, work: 4, heat: 1100, heatK: 1800, power: 100, learn: 3, hours: 8, needs: ['steam'], place: 'works' }),
  making('gather native copper', { gives: [['native copper', 20]], wastes: [['waste rock', 180]], water: 200, work: 100, place: 'field', needs: ['metal'] }),
  making('hammer copper', { takes: [['native copper', 10]], gives: [['copper tools', 8]], wastes: [['flakes', 2]], work: 40, learn: 5, needs: ['metal'] }),
  making('gather vent crust', { gives: [['vent crust', 100]], wastes: [['mud', 100]], water: 200, work: 60, place: 'water', needs: ['metal'] }),
  making('anneal vent copper', { takes: [['vent crust', 100]], gives: [['copper', 20]], wastes: [['sulphide dross', 80]], work: 40, heat: 40, heatK: 700, needs: ['metal'], place: 'water' }),
  making('leach by living things', { takes: [['iron ore', 100], ['greens', 60]], gives: [['iron', 20]], wastes: [['gangue and spent broth', 140]], work: 20, hours: 4000, learn: 5, needs: ['bred tools'], place: 'water' }),
  making('win by current', { takes: [['vent crust', 100]], gives: [['copper', 30]], wastes: [['sludge', 70]], work: 8, power: 150, needs: ['electric'], place: 'works' }),
  making('forge tools', { takes: [['iron', 10], ['charcoal', 4]], gives: [['tools', 9]], wastes: [['scale and gas', 5]], air: 0, work: 30, heat: 60, heatK: 1400, learn: 5, needs: ['metal', 'fire'] }),
  making('press tools', { takes: [['iron', 10]], gives: [['tools', 9]], wastes: [['swarf', 1]], work: 1.5, power: 40, needs: ['electric'], place: 'works' }),
  making('grow tools', { takes: [['greens', 20]], gives: [['grown tools', 3]], wastes: [['shed', 17]], work: 15, hours: 8000, learn: 8, needs: ['grown tools'], place: 'water' }),
  making('melt glass', { takes: [['sand', 8], ['wood', 8]], gives: [['pots', 7]], wastes: [['ash and gas', 9]], work: 8, heat: 70, heatK: 1500, learn: 3, needs: ['glass', 'fire'] }),
  making('dig sand', { gives: [['sand', 500]], wastes: [['silt', 100]], water: 600, work: 3, place: 'field' }),
  making('refine silicon', { takes: [['sand', 30], ['coke', 14]], gives: [['silicon', 10]], wastes: [['gas', 34]], work: 6, heat: 1500, heatK: 2000, power: 2500, learn: 6, needs: ['computing by current'], place: 'works' }),
  making('make chips', { takes: [['silicon', 2], ['copper', 0.1]], gives: [['chips', 0.05]], wastes: [['offcut and spent solvent', 100]], water: 97.95, work: 8, power: 3000, learn: 8, hours: 2000, needs: ['chip works'], place: 'works' }),
  making('assemble devices', { takes: [['chips', 0.1], ['copper', 0.3]], gives: [['devices', 0.38]], wastes: [['offcuts', 0.02]], work: 2, power: 20, learn: 2, needs: ['chip works'], place: 'works' }),
  making('smelt in orbit', { takes: [['loose rock', 1000]], gives: [['orbit metal', 120]], wastes: [['orbit slag and oxygen', 880]], work: 4, heat: 4000, heatK: 2000, power: 3000, learn: 8, needs: ['orbital smelting'], place: 'orbit' }),
];

export const taken = (m: Making) => m.takes.reduce((sum, p) => sum + p.kg, 0) + m.draws.waterKg + m.draws.airKg;
export const given = (m: Making) => m.gives.reduce((sum, p) => sum + p.kg, 0) + m.wastes.reduce((sum, w) => sum + w.kg, 0);
