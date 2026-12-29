import { childOf, draw } from '../../core/chain';

export interface Gases { co2?: number; o2?: number; ch4?: number; h2?: number; he?: number; so2?: number }
export const nitrogen = (g: Gases) => 1 - (g.co2 ?? 0) - (g.o2 ?? 0) - (g.ch4 ?? 0) - (g.h2 ?? 0) - (g.he ?? 0) - (g.so2 ?? 0);

const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * Air of a world with a sea. Leaves need air with oxygen, and oxygen comes only when life has filled all that takes it up: some 2.3 billion years here, sooner or later elsewhere, and life itself takes its time.
 * Before that the air has carbon dioxide and, where there is life, marsh gas and its haze. Rock takes carbon dioxide out of warm wet air, so what gets little light keeps much of it (Walker, Hays and Kasting 1981).
 * One world is known: the spread about it is OURS.
 */
export function seaAir(past: { world: number; light: number }, ageGyr: number): { gases: Gases; haze: number; hazeKind: 'tar' | 'salt' | 'damp' | 'clear' | 'spray' } {
  const s = childOf(past.world, 'land', 1), u = (n: string) => draw(s, `air.${n}`), rise = 1.1 + 3.2 * u('oxygen') ** 1.3, up = step(rise - 0.3, rise + 0.5, ageGyr), begun = ageGyr > 0.3 + 1.2 * u('begins');
  const co2 = Math.min(0.8, 4e-4 * 10 ** (3 * step(0.95, 0.45, past.light) + 1.2 * (u('rock') - 0.5) + 1.3 * (1 - up))), o2 = up * (0.06 + 0.28 * u('leaves')), ch4 = begun && up < 0.5 ? 0.002 * u('marsh') : 0, thick = ch4 > 0.001;
  const oxygen = o2 > .005 ? Number(o2.toFixed(3)) : 0;
  const methane = Number(ch4.toPrecision(2));
  const carbon = Math.min(Number(co2.toPrecision(3)), 1 - oxygen - methane);
  const gases = { ...oxygen > 0 && { o2: oxygen }, co2: carbon, ...methane > 0 && { ch4: methane } };
  return { gases, haze: Number((thick ? 0.2 + 0.4 * u('haze') : 0.05 + 0.22 * u('haze') ** 1.5).toFixed(3)), hazeKind: thick ? 'tar' : (['salt', 'damp', 'clear', 'spray'] as const)[Math.floor(4 * u('grain'))]! };
}
