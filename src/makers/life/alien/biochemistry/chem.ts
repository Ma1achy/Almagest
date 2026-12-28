import { broken } from '../../../../core/result';
// source: cloud/other-life 6fc4f4dc8 other-life/chem.ts
export type Energy = 'light' | 'redox' | 'heat' | 'field' | 'charge' | 'brine';
type Kelvin = number;
type Bar = number;
type JoulesPerMol = number;
type Pascals = number;
type KgPerM3 = number;
type ElectronVolts = number;
type PerM3 = number;
type UnitShare = number;
type WattsPerM2 = number;
type Kilograms = number;
export interface Solvent { id: string; melt: Kelvin; boil: Kelvin; vap: JoulesPerMol; critT: Kelvin; critP: Bar; tar?: (T: Kelvin) => number }
export const SOLVENTS: Record<string, Solvent> = {
  water: { id: 'water', melt: 273, boil: 373, vap: 40700, critT: 647, critP: 221 }, ammonia: { id: 'ammonia', melt: 195, boil: 240, vap: 23300, critT: 405, critP: 113 }, methane: { id: 'methane', melt: 91, boil: 112, vap: 8200, critT: 191, critP: 46 }, silicone: { id: 'silicone', melt: 223, boil: 760, vap: 75000, critT: 900, critP: 12 }, sulphur: { id: 'sulphur', melt: 388, boil: 718, vap: 45000, critT: 1314, critP: 207, tar: T => tar(T) }, brine: { id: 'brine', melt: 252, boil: 382, vap: 41000, critT: 670, critP: 250 }, carbonic: { id: 'carbonic', melt: 217, boil: 195, vap: 15300, critT: 304, critP: 74 }, none: { id: 'none', melt: 0, boil: 1e9, vap: 1e5, critT: 1e9, critP: 1e9 },
};
export interface Chem {
  id: string; solvent: string; from: Kelvin; best: Kelvin; to: Kelvin; low: Bar; high: Bar; eats: Energy[];
  stiff: Pascals; strong: Pascals; dense: KgPerM3; index: number;
  quick: number; barrier: ElectronVolts;
  spoils?: { gas: 'steam' | 'oxygen'; over: Bar }; ions?: PerM3; waste: string; known: string; guess: string; ours: string;
}
export const CHEMS: Chem[] = [
  { id: 'water-carbon', solvent: 'water', from: 258, best: 310, to: 395, low: 0.006, high: 1100, eats: ['light', 'redox'], stiff: 1e8, strong: 1e7, dense: 1050, index: 1.38, quick: 1, barrier: 0.65, waste: 'carbon dioxide, dung', known: 'all life we know', guess: '-', ours: 'nothing; here so that worlds can be compared' },
  { id: 'silicone', solvent: 'silicone', from: 330, best: 520, to: 640, low: 0.05, high: 300, eats: ['redox', 'light', 'heat'], stiff: 3e6, strong: 7e6, dense: 1080, index: 1.41, quick: 1.6, barrier: 0.55, spoils: { gas: 'steam', over: 0.2 }, waste: 'silica, drawn out as hot glass', known: 'silicone rubber stays soft from about 150 K to over 570 K; burnt silicon compounds leave solid silica; glass sponges and diatoms grow silica in patterns', guess: 'silicon side by side with carbon as a building atom, most of all in strong acid (Petkowski, Bains and Seager 2020, who find silicon-led life unlikely)', ours: 'a body of silicone gel that burns silane-rich food at its pores and pulls the melted silica into tubes' },
  { id: 'sulphur', solvent: 'sulphur', from: 392, best: 425, to: 700, low: 0.0002, high: 180, eats: ['heat', 'redox'], stiff: 1e7, strong: 2e6, dense: 1800, index: 1.95, quick: 0.8, barrier: 0.5, waste: 'needles of solid sulphur, sulphur dioxide', known: 'sulphur melts at 388 K, runs like water to 432 K, then turns thick as tar and dark red; solid it is yellow and brittle', guess: 'liquid sulphur as a dissolver of life: too little is known to say (Bains and others 2024)', ours: 'a body of melt in a skin of its own crystal, limp by day and a statue by night' },
  { id: 'electride', solvent: 'ammonia', from: 196, best: 232, to: 330, low: 0.06, high: 100, eats: ['field', 'redox'], stiff: 1.2e11, strong: 3e8, dense: 5200, index: 1.33, quick: 0.35, barrier: 0.45, spoils: { gas: 'steam', over: 0.05 }, waste: 'rust and spent foil', known: 'alkali metal dissolves in ammonia as free electrons: deep blue when thin, bronze and conducting when strong; voltage lays an oxide film on metal whose thickness, and colour, goes with the volts; bacteria build with iron; fish sense by weak electric fields', guess: 'ammonia as a dissolver of life (old idea; rarely found as a pure liquid, Bains and others 2024)', ours: 'wiring of free electrons for nerves, bodies of plated metal, and life from the difference in charge between ground and sky' },
  { id: 'methane', solvent: 'methane', from: 90.7, best: 95, to: 118, low: 0.1, high: 40, eats: ['redox', 'light'], stiff: 4e8, strong: 4e6, dense: 900, index: 1.44, quick: 0.004, barrier: 0.09, spoils: { gas: 'oxygen', over: 0.001 }, waste: 'methane, brown tar', known: 'acetylene and hydrogen lie about on Titan and would give 334 kJ a mole', guess: 'hydrogen-breathing life (McKay and Smith 2005); skins of vinyl cyanide (Stevenson and others 2015); others call cold solvents very unlikely', ours: 'sails of wax, tens of metres wide and a hair thick, that comb food from the air' },
  { id: 'spar', solvent: 'brine', from: 255, best: 330, to: 400, low: 0.01, high: 500, eats: ['brine', 'heat'], stiff: 4e10, strong: 1e7, dense: 2300, index: 1.53, quick: 2e-5, barrier: 0.6, waste: 'clay and iron it cannot build in', known: 'crystals grow from strong brine and dissolve in weak; pockets of brine creep through salt by melting it on the warm side and laying it down on the cold side, 0.1 to 30 m a year', guess: 'minerals as the first genes (Cairns-Smith, clay; PRIOR)', ours: 'a thicket of spar with a film of brine for flesh, that grows at its front and is eaten at its back, and so walks' },
  { id: 'dust', solvent: 'none', from: 3, best: 150, to: 1500, low: 1e-18, high: 2e-6, eats: ['charge'], stiff: 1e-6, strong: 1e-6, dense: 1e-9, index: 1, quick: 0.5, barrier: 0, ions: 1e6, waste: 'grains worn too small to hold', known: 'charged dust in thin plasma forms crystals; dust stands over the Moon and Saturn has dark spokes, both laid to charge', guess: 'dust strings that wind up as helices, split and copy (Tsytovich and others 2007, by computer; a co-author would not call it life)', ours: 'ropes of such helices some hundred metres long that graze on meteor dust at the edge of the air' },
  { id: 'dense-gas', solvent: 'carbonic', from: 305, best: 350, to: 420, low: 74, high: 900, eats: ['light', 'redox', 'heat'], stiff: 3e9, strong: 6e7, dense: 1300, index: 1.5, quick: 60, barrier: 0.6, waste: 'grey tar', known: 'over 304 K and 74 bar carbon dioxide is one dense fluid that dissolves oils and carries matter some ten times faster than water; some enzymes work in it', guess: 'life in it (Budisa and Schulze-Makuch 2014, PRIOR)', ours: 'small fliers with glass-film wings that live a whole day in ten minutes' },
];
export const chem = (id: string): Chem => { const c = CHEMS.find(c => c.id === id); if (!c) broken('no chemistry ' + id); return c; };
export interface Site { T: Kelvin; swing: Kelvin; p: Bar; has: Record<string, UnitShare>; feeds: Partial<Record<Energy, WattsPerM2>>; steam?: Bar; oxygen?: Bar; ions?: PerM3; g: number }
// source: Clausius-Clapeyron
export function span(s: Solvent, p: number): [number, number] | null { if (s.id === 'none') return [0, 1e9]; if (s.id === 'carbonic') return p >= s.critP ? [s.critT, 1e3] : null; const b = 1 / (1 / s.boil - 8.314 * Math.log(Math.max(1e-12, p)) / s.vap), top = p >= s.critP ? s.critT : Math.min(b, s.critT); return top > s.melt ? [s.melt, top] : null; }
export interface Fit { ok: boolean; why: string;   awake: number;   pace: number;   T: number }
export function fit(c: Chem, s: Site): Fit {
  const no = (why: string): Fit => ({ ok: false, why, awake: 0, pace: 0, T: s.T }), v = SOLVENTS[c.solvent]!; if (s.p < c.low) return no('the air is too thin'); if (s.p > c.high) return no('the pressure is too great'); if (c.ions !== undefined && (s.ions ?? 0) < c.ions) return no('too few ions to charge its dust');
  if (c.solvent !== 'none' && !((s.has[c.solvent] ?? 0) > 0)) return no(`there is no ${c.solvent}`); const l = span(v, s.p); if (!l) return no(`${c.solvent} is never liquid at this pressure`); const lo = Math.max(l[0], c.from), hi = Math.min(l[1], c.to); if (hi <= lo) return no(`${c.solvent} boils before the body works`);
  let n = 0, best = 0, T = s.T; const N = 96; for (let i = 0; i < N; i++) { const t = s.T + s.swing * Math.cos(2 * Math.PI * (i + 0.5) / N); if (t < lo || t > hi) continue; n++; const k = speed(c, t); if (k > best) { best = k; T = t; } } if (!n) return no(s.T + s.swing < lo ? 'it is too cold at every hour' : s.T - s.swing > hi ? 'it is too hot at every hour' : 'the day leaps over the span it can live in');
  if (c.spoils && (s[c.spoils.gas] ?? 0) > c.spoils.over) return no(`${c.spoils.gas} breaks it down`); const food = c.eats.reduce((a, e) => a + (s.feeds[e] ?? 0), 0); if (food < 0.02 * c.quick) return no('there is not enough to eat'); return { ok: true, why: '', awake: n / N, pace: best, T };
}
const kB = 8.617e-5;
// source: Gillooly et al. 2001 (form), ESTIMATE (non-carbon barriers)
export const speed = (c: Chem, T: number): number => c.quick * (T > c.best ? Math.max(0, 1 - ((T - c.best) / Math.max(1, c.to - c.best)) ** 2) : Math.exp(-c.barrier / kB * (1 / T - 1 / c.best))) / (1 + (SOLVENTS[c.solvent]!.tar?.(T) ?? 0));
// source: Kleiber 1/4-power metabolic time scaling relative to 30 kg reference
export const pace = (c: Chem, T: Kelvin, kg: Kilograms): number => speed(c, T) * (30 / Math.max(1e-9, kg)) ** 0.25;
export const living = (s: Site, imaginedLife = false): { chem: Chem; fit: Fit }[] => CHEMS.filter(c => imaginedLife || c.id === 'water-carbon').map(c => ({ chem: c, fit: fit(c, s) })).filter(x => x.fit.ok).sort((a, b) => b.fit.pace * b.fit.awake - a.fit.pace * a.fit.awake);
// source: liquid sulphur viscosity 0.007 Pa s at 430 K, 92 at 460 K
export const tar = (T: number): number => { const q: [number, number][] = [[388, -1.92], [430, -2.15], [436, 0.3], [446, 1.6], [460, 1.96], [520, 1.2], [600, 0.0], [700, -1.0]]; for (let i = 1; i < q.length; i++) if (T <= q[i]![0]) { const [a, b] = [q[i - 1]!, q[i]!], t = Math.max(0, (T - a[0]) / (b[0] - a[0])); return 10 ** (a[1] + (b[1] - a[1]) * t); } return 0.1; };
