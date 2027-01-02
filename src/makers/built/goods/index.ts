import { broken } from '../../../core/result';
import { hasSubstance } from '../../../core/physics/matter/substances/index';

export type Form = 'raw' | 'bulk' | 'sheet' | 'fibre' | 'cloth' | 'vessel' | 'tool' | 'bar' | 'part' | 'food' | 'fuel' | 'liquid';
export type Air = 'any' | 'dry' | 'cold' | 'sealed' | 'under water' | 'vacuum';
export type Carriage = 'loose' | 'baled' | 'sealed jars' | 'cold' | 'padded' | 'live';
export interface Good {
  readonly id: string;
  readonly stuff: string;
  readonly form: Form;
  readonly unitKg: number;
  readonly keepsDays: number;
  readonly air: Air;
  readonly carried: Carriage;
  readonly heldJKg: number;
}

const good = (id: string, stuff: string, form: Form, unitKg: number, keepsDays: number, air: Air, carried: Carriage, heldMJKg = 0): Good =>
  ({ id, stuff, form, unitKg, keepsDays, air, carried, heldJKg: heldMJKg * 1e6 });

const YEAR = 365.25, LONG = 100 * YEAR;
// source: heat held, FAO 2003 Food energy (grain 14, fresh fish 5, meat 8, plant food 3 MJ/kg); wood 17, charcoal 30, coal 27, coke 29, iron taken from haematite 7.4, silicon from quartz 32, aluminium from alumina 31 (NIST-JANAF tables); the rest holds none that a making draws
export const GOODS: readonly Good[] = [
  good('grain', 'leaf tissue', 'food', 1, YEAR, 'dry', 'baled', 14),
  good('flour', 'leaf tissue', 'food', 1, 120, 'dry', 'baled', 14),
  good('bread', 'leaf tissue', 'food', 0.5, 4, 'any', 'baled', 10),
  good('greens', 'leaf tissue', 'food', 0.3, 5, 'cold', 'baled', 3),
  good('fish', 'animal tissue', 'food', 1, 1, 'cold', 'cold', 5),
  good('dried fish', 'animal tissue', 'food', 0.3, 180, 'dry', 'baled', 12),
  good('meat', 'animal tissue', 'food', 1, 3, 'cold', 'cold', 8),
  good('salt', 'salt', 'bulk', 25, LONG, 'dry', 'baled'),
  good('hide', 'dark hide', 'raw', 8, 3, 'cold', 'baled', 9),
  good('leather', 'dark hide', 'sheet', 3, 20 * YEAR, 'dry', 'baled', 18),
  good('fibre', 'hemp fibre', 'fibre', 1, 5 * YEAR, 'dry', 'baled', 16),
  good('cloth', 'canvas', 'cloth', 0.6, 8 * YEAR, 'dry', 'baled', 16),
  good('sea fibre', 'aramid', 'fibre', 1, 2 * YEAR, 'under water', 'baled', 14),
  good('sea cloth', 'canvas', 'cloth', 0.6, 2 * YEAR, 'under water', 'baled', 14),
  good('wood', 'green wood', 'raw', 20, 2 * YEAR, 'any', 'loose', 17),
  good('charcoal', 'carbon', 'fuel', 1, LONG, 'dry', 'baled', 30),
  good('coal', 'carbon', 'fuel', 1, LONG, 'any', 'loose', 27),
  good('coke', 'carbon', 'fuel', 1, LONG, 'any', 'loose', 29),
  good('clay', 'silt', 'raw', 1, LONG, 'any', 'loose'),
  good('pots', 'fired clay', 'vessel', 1.5, 30 * YEAR, 'any', 'padded'),
  good('stone', 'limestone', 'raw', 40, LONG, 'any', 'loose'),
  good('shell', 'alien shell', 'raw', 0.5, LONG, 'any', 'loose'),
  good('iron ore', 'haematite', 'raw', 1, LONG, 'any', 'loose'),
  good('native copper', 'copper', 'raw', 1, LONG, 'any', 'loose'),
  good('vent crust', 'goethite', 'raw', 1, LONG, 'any', 'loose'),
  good('iron', 'iron', 'bar', 5, 30 * YEAR, 'dry', 'loose', 7.4),
  good('copper', 'copper', 'bar', 5, 100 * YEAR, 'any', 'loose'),
  good('tools', 'steel', 'tool', 1.5, 10 * YEAR, 'dry', 'padded', 7.4),
  good('copper tools', 'copper', 'tool', 1.5, 30 * YEAR, 'any', 'padded'),
  good('grown tools', 'bamboo', 'tool', 1, YEAR, 'any', 'padded', 14),
  good('sand', 'quartz', 'raw', 1, LONG, 'any', 'loose'),
  good('silicon', 'carbon', 'part', 0.1, LONG, 'sealed', 'padded', 32),
  good('chips', 'solar cell', 'part', 0.01, 20 * YEAR, 'sealed', 'padded', 32),
  good('devices', 'aluminium', 'part', 0.4, 8 * YEAR, 'dry', 'padded', 31),
  good('loose rock', 'ordinary chondrite', 'raw', 100, LONG, 'vacuum', 'loose'),
  good('orbit metal', 'titanium', 'bar', 100, LONG, 'vacuum', 'loose'),
];

const byId = new Map(GOODS.map(g => [g.id, g]));
export const goodOf = (id: string): Good => byId.get(id) ?? broken(`no good '${id}'`);
export const goodsWithoutStuff = (): readonly string[] => GOODS.filter(g => !hasSubstance(g.stuff)).map(g => g.id);
